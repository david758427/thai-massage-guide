import { signIn, readLaunch } from "/beagle-connect.js";

const doors = {
  installed: "http://127.0.0.1:8766",
  web: "https://app.beagle.chat",
};
let account = null;
let authIntent = "customer";

const getJson = async (url, options = {}) => {
  const response = await fetch(url, { credentials: "include", ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || body.error || `HTTP ${response.status}`);
  return body;
};
const setMessage = (id, message, error = false) => {
  const node = document.getElementById(id);
  if (!node) return;
  node.textContent = message;
  node.style.color = error ? "#ff9eaa" : "#d8b5f3";
  node.classList.add("show");
};
const modal = (id, isOpen) => {
  document.getElementById(id)?.classList.toggle("open", isOpen);
  document.body.style.overflow = isOpen ? "hidden" : "";
};
const roles = () => account?.roles || [];
const signedIn = () => !!account?.user?.userid;

function addPanel(container, { merchant = false } = {}) {
  if (!container || container.querySelector(".beagle-login-panel")) return;
  const oldForm = container.querySelector("form");
  if (oldForm) oldForm.hidden = true;
  const oldTabs = container.querySelector(".auth-tabs");
  if (oldTabs) oldTabs.hidden = true;
  const note = container.querySelector(".auth-note");
  if (note) note.hidden = true;

  const panel = document.createElement("div");
  panel.className = "beagle-login-panel";
  panel.innerHTML = `
    <div class="beagle-identity-card" id="${merchant ? "merchant" : "customer"}BeagleIdentity"></div>
    <div class="beagle-login-actions">
      <button class="auth-submit" type="button" data-door="installed">使用桌面版 Beagle 登录</button>
      <button class="auth-submit beagle-web-login" type="button" data-door="web">使用 Beagle 网页版登录</button>
    </div>
    <div class="auth-status" id="${merchant ? "merchant" : "customer"}BeagleStatus" role="status"></div>
    ${merchant ? '<label class="auth-field beagle-shop-field">店铺名称<input id="beagleShopName" maxlength="100" placeholder="填写你要管理的店铺"></label><button class="auth-submit beagle-register-merchant" type="button" hidden>为当前 Beagle 账号添加商家身份</button>' : '<p class="auth-note beagle-note">登录即创建或继续使用 Beagle 身份；同一身份也可申请商家权限。游客可以继续浏览。</p>'}
  `;
  container.append(panel);
  panel.querySelectorAll("[data-door]").forEach(button => button.addEventListener("click", () => loginWithBeagle(button.dataset.door)));
  if (merchant) panel.querySelector(".beagle-register-merchant").addEventListener("click", registerMerchant);
}

function preparePanels() {
  addPanel(document.querySelector("#userAuthModal .merchant-auth-body"));
  addPanel(document.querySelector("#merchantAuthModal .merchant-auth-body"), { merchant: true });
  document.querySelector("#userAuthModal .eyebrow")?.replaceChildren("BEAGLE IDENTITY");
  document.querySelector("#merchantAuthModal .eyebrow")?.replaceChildren("BEAGLE MERCHANT");
  document.querySelector("#userAuthTitle")?.replaceChildren("Beagle 账号");
  document.querySelector("#merchantAuthTitle")?.replaceChildren("商家工作台");
  const userSub = document.querySelector("#userAuthTitle")?.parentElement?.querySelector("p");
  if (userSub) userSub.textContent = "使用 Beagle 登录后查看店铺详情、预约服务和发表评价";
  const merchantSub = document.querySelector("#merchantAuthTitle")?.parentElement?.querySelector("p");
  if (merchantSub) merchantSub.textContent = "使用同一个 Beagle 身份登录，或为账号添加商家权限";
}

function setAuthUI() {
  const button = document.querySelector("#userNavButton");
  if (button) button.textContent = signedIn() ? "退出 Beagle" : "Beagle 登录";
  window.__yuyadoBeagleBridge?.setUserSignedIn(signedIn());
  const customerIdentity = document.querySelector("#customerBeagleIdentity");
  const merchantIdentity = document.querySelector("#merchantBeagleIdentity");
  for (const node of [customerIdentity, merchantIdentity]) {
    if (!node) continue;
    node.textContent = signedIn() ? `已连接 Beagle：${account.user.name || account.user.userid}` : "尚未连接 Beagle";
  }
  const addMerchant = document.querySelector(".beagle-register-merchant");
  const shopField = document.querySelector(".beagle-shop-field");
  if (addMerchant) {
    const hasMerchant = roles().includes("merchant");
    addMerchant.hidden = !signedIn() || hasMerchant;
    if (shopField) shopField.hidden = !signedIn() || hasMerchant;
    addMerchant.textContent = hasMerchant ? "商家身份已启用" : "为当前 Beagle 账号添加商家身份";
  }
}

async function loadAccount() {
  try {
    account = await getJson("/api/account");
  } catch {
    account = null;
  }
  setAuthUI();
  window.render?.();
  return account;
}

async function loginWithBeagle(door) {
  const prefix = authIntent === "merchant" ? "merchant" : "customer";
  setMessage(`${prefix}BeagleStatus`, "正在连接 Beagle…");
  const popup = window.open("about:blank", "beagle-connect", "width=420,height=560");
  if (!popup) return setMessage(`${prefix}BeagleStatus`, "请允许弹出窗口后再试。", true);
  try {
    const { nonce } = await getJson("/api/auth/nonce");
    const identity = await signIn({ nonce, origins: [doors[door]], existingWindow: popup });
    await getJson("/api/auth/sign-in", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(identity),
    });
    await loadAccount();
    modal("userAuthModal", false);
    modal("merchantAuthModal", false);
    if (authIntent === "merchant") {
      if (roles().includes("merchant")) window.__yuyadoBeagleBridge?.openDashboard();
      else {
        modal("merchantAuthModal", true);
        setMessage("merchantBeagleStatus", "已登录。填写店铺名称即可为同一 Beagle 账号添加商家身份。");
        setAuthUI();
      }
    } else {
      const action = window.__yuyadoBeagleBridge?.takePendingAction();
      if (action?.type === "detail") window.showDetail(action.id);
      else if (action?.type === "booking") window.openBooking(action.id);
    }
  } catch (error) {
    try { popup.close(); } catch {}
    setMessage(`${prefix}BeagleStatus`, error.message || "Beagle 登录失败，请重试。", true);
  }
}

async function registerMerchant() {
  const shopName = document.querySelector("#beagleShopName")?.value.trim();
  if (!shopName) return setMessage("merchantBeagleStatus", "请先填写店铺名称。", true);
  try {
    account = await getJson("/api/account/merchant", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shopName }),
    });
    setAuthUI();
    modal("merchantAuthModal", false);
    window.__yuyadoBeagleBridge?.openDashboard();
  } catch (error) {
    setMessage("merchantBeagleStatus", error.message || "商家身份添加失败。", true);
  }
}

window.openUserAuth = (mode = "login", resume = null) => {
  authIntent = "customer";
  if (resume) window.__yuyadoBeagleBridge?.setPendingAction(resume);
  preparePanels(); setAuthUI(); modal("userAuthModal", true);
};
window.closeUserAuth = () => modal("userAuthModal", false);
window.showMerchantAuth = () => {
  authIntent = "merchant";
  preparePanels(); setAuthUI(); modal("merchantAuthModal", true);
};
window.closeMerchantAuth = () => modal("merchantAuthModal", false);
window.userNavAction = async () => {
  if (signedIn()) {
    try { await getJson("/api/auth/logout", { method: "POST" }); } catch {}
    account = null;
    window.__yuyadoBeagleBridge?.setPendingAction(null);
    setAuthUI(); window.render?.(); window.showList?.();
  } else window.openUserAuth("login");
};
window.logoutMerchant = window.userNavAction;
window.openBusiness = async () => {
  authIntent = "merchant";
  if (!signedIn()) return window.showMerchantAuth();
  if (!roles().includes("merchant")) return window.showMerchantAuth();
  window.__yuyadoBeagleBridge?.openDashboard();
};
window.openBusinessFor = async id => {
  authIntent = "merchant";
  if (!signedIn() || !roles().includes("merchant")) return window.showMerchantAuth();
  window.__yuyadoBeagleBridge?.openDashboardFor(id);
};

document.addEventListener("DOMContentLoaded", async () => {
  preparePanels();
  const bridge = window.__yuyadoBeagleBridge;
  if (bridge) bridge.setUserSignedIn(false);
  account = null;
  try {
    const launch = await readLaunch();
    if (launch) await getJson("/api/auth/launch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(launch) });
  } catch (error) {
    setMessage("customerBeagleStatus", error.message || "Beagle 启动验证失败。", true);
  }
  await loadAccount();
});
