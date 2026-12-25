/* Auth thật: credential chỉ gửi đến /api/auth cùng origin qua HTTPS.
   Cookie HttpOnly được server đặt; không lưu token/mật khẩu vào localStorage. */
(() => {
  "use strict";
  const el = id => document.getElementById(id);
  const login = el("loginButton"), logout = el("logoutButton"), dialog = el("loginDialog");
  const error = el("loginError"), submit = el("submitLogin");
  let busy = false, checking = false, generation = 0, expiresAt = 0;
  let channel = null, expiryTimer = null;
  try { if ("BroadcastChannel" in window) channel = new BroadcastChannel("bank-v9-session"); } catch (_) {}
  function notice(message = "") {
    el("authNotice").textContent = message;
    el("authNotice").hidden = !message;
  }
  function setBusy(value) {
    busy = value;
    login.disabled = value;
    logout.disabled = value;
    submit.disabled = value;
    el("closeLogin").disabled = value;
    el("cancelLogin").disabled = value;
  }
  async function requestAuth(payload) {
    const options = { credentials: "same-origin", cache: "no-store",
      headers: { Accept: "application/json" } };
    if (payload) {
      options.method = "POST";
      options.headers["Content-Type"] = "application/json";
      options.headers["X-Bank-Request"] = "1";
      options.body = JSON.stringify(payload);
    }
    if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) options.signal = AbortSignal.timeout(15000);
    const res = await fetch("/api/auth", options);
    const data = await res.json();
    if (!res.ok) throw Object.assign(new Error(data.error || "SERVER_ERROR"), { code: data.error });
    return data;
  }
  function setSession(data) {
    const authenticated = data.authenticated === true && Number.isFinite(data.expiresAt) && data.expiresAt > Date.now();
    expiresAt = authenticated ? data.expiresAt : 0;
    if (IS_ADMIN !== authenticated) setAdminMode(authenticated);
    if (expiryTimer) clearTimeout(expiryTimer);
    if (authenticated) {
      expiryTimer = setTimeout(() => {
        if (Date.now() >= expiresAt) {
          setAdminMode(false);
          expiresAt = 0;
          notice("Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.");
        }
      }, Math.max(0, expiresAt - Date.now() + 50));
    }
  }
  function notifyTabs() {
    try { channel?.postMessage("check"); } catch (_) {}
  }
  async function checkSession() {
    if (busy || checking) return;
    checking = true;
    const current = generation;
    try {
      const data = await requestAuth();
      if (current !== generation) return;
      const wasAdmin = IS_ADMIN;
      setSession(data);
      if (wasAdmin && !IS_ADMIN) notice("Phiên quản trị đã kết thúc. Hãy đăng nhập lại.");
    } catch (_) {
      if (current === generation && IS_ADMIN) {
        setSession({ authenticated: false });
        notice("Không thể kiểm tra phiên quản trị. Hãy kiểm tra mạng và đăng nhập lại.");
      }
    } finally { checking = false; }
  }
  function openLogin() {
    if (busy || IS_ADMIN) return;
    notice();
    error.textContent = "";
    el("loginPassword").value = "";
    dialog.showModal();
    el("loginUsername").focus();
  }
  function closeLogin() {
    if (busy) return;
    el("loginPassword").value = "";
    error.textContent = "";
    dialog.close();
  }
  login.onclick = openLogin;
  el("closeLogin").onclick = el("cancelLogin").onclick = closeLogin;
  dialog.addEventListener("cancel", e => {
    if (busy) e.preventDefault();
    else { el("loginPassword").value = ""; error.textContent = ""; }
  });
  el("loginForm").onsubmit = async e => {
    e.preventDefault();
    if (busy) return;
    generation++;
    setBusy(true);
    error.textContent = "";
    const payload = { action: "login", username: el("loginUsername").value.trim(),
      password: el("loginPassword").value };
    try {
      const data = await requestAuth(payload);
      if (data.authenticated !== true) throw new Error("SERVER_ERROR");
      // Verify that the browser accepted the secure cookie.
      const verified = await requestAuth();
      if (!verified.authenticated) throw Object.assign(new Error("COOKIE_REQUIRED"), {code:"COOKIE_REQUIRED"});
      setSession(verified);
      notice();
      dialog.close();
      notifyTabs();
    } catch (err) {
      const messages = {
        INVALID_CREDENTIALS: "Sai tài khoản hoặc mật khẩu.",
        NOT_CONFIGURED: "Chưa cấu hình tài khoản quản trị trên Vercel.",
        TOO_MANY_ATTEMPTS: "Thử quá nhiều lần. Vui lòng chờ khoảng 10 phút.",
        COOKIE_REQUIRED: "Không thể lưu phiên đăng nhập. Hãy cho phép cookie của website."
      };
      error.textContent = messages[err.code] || "Không thể đăng nhập. Kiểm tra kết nối hoặc cấu hình Vercel.";
    } finally {
      el("loginPassword").value = "";
      setBusy(false);
    }
  };
  logout.onclick = async () => {
    if (busy) return;
    if (typeof dashboardDirty !== "undefined" && dashboardDirty && !confirm("Đăng xuất sẽ bỏ các thay đổi chưa công bố. Tiếp tục?")) return;
    generation++;
    setBusy(true);
    try {
      await requestAuth({ action: "logout" });
      setSession({ authenticated: false });
      notice();
      notifyTabs();
    } catch (_) {
      notice("Chưa đăng xuất được. Vui lòng thử lại khi có kết nối mạng.");
    } finally { setBusy(false); }
  };
  if (channel) channel.onmessage = () => checkSession();
  window.addEventListener("focus", checkSession);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkSession(); });
  // Xác minh định kỳ để giao diện không ở chế độ admin khi phiên đã bị đổi/hết hạn.
  setInterval(() => { if (!document.hidden && IS_ADMIN) checkSession(); }, 60000);
  checkSession().then(() => {
    if (new URLSearchParams(location.search).get("login") === "1" && !IS_ADMIN) openLogin();
  });
})();
