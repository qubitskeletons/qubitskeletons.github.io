(function () {
  const E = ethers, W = WOTS, C = window.QSK_CONFIG;
  const $ = (s, r = document) => r.querySelector(s);
  const el = (t, props = {}, ...kids) => { const n = Object.assign(document.createElement(t), props); kids.forEach((k) => n.append(k)); return n; };
  const ABI = [
    "function reserve(bytes32 h)",
    "function mint(uint256 tokenId, bytes blob, bytes32[14] proof, bytes12 traits, bytes32[14] traitsProof, bytes32 root, bytes32 salt)",
    "function vaultTransfer(uint256 tokenId, bytes32 newRoot, bytes32 rand, bytes32 pkSeed, bytes32[67] sig)",
    "function unvault(uint256 tokenId, address to, bytes32 rand, bytes32 pkSeed, bytes32[67] sig)",
    "function list(uint256 tokenId, (bytes32 newRoot, uint128 price, address payout, uint64 expiryBlock, bytes32 cancelHash) t, bytes32 rand, bytes32 pkSeed, bytes32[67] sig)",
    "function buy(uint256 tokenId, bytes32 buyerRoot, bytes32 expectedCommitment) payable",
    "function cancel(bytes32 cancelSecret)",
    "function withdraw()",
    "function ownerOf(uint256) view returns (address)",
    "function commitmentOf(uint256) view returns (bytes32)",
    "function reservedAt(bytes32) view returns (uint256)",
    "function mintedBy(address) view returns (uint256)",
    "function credit(address) view returns (uint256)",
    "function canReceive(uint256 tokenId, bytes32 root) view returns (bool)",
    "function commitmentFor(uint256 tokenId, bytes32 root) view returns (bytes32)",
    "function messageDigest(uint8 action, uint256 tokenId, bytes32 cur, bytes32 target, bytes32 rand) view returns (bytes32)",
    "function listTarget((bytes32 newRoot, uint128 price, address payout, uint64 expiryBlock, bytes32 cancelHash) t) pure returns (bytes32)",
    "function activeListing(uint256) view returns (bool live, (bytes32 commitment, uint128 price, uint64 expiryBlock, address payout, bytes32 cancelHash) l)",
    "function tokenURI(uint256) view returns (string)",
    "function isVaulted(uint256) view returns (bool)",
    "function RESERVE_WINDOW() view returns (uint256)",
    "function MAX_SUPPLY() view returns (uint256)",
  ];
  const A_TRANSFER = 1, A_UNVAULT = 2, A_LIST = 3;
  const S = { master: null, chainId: null, c: null, ro: null, rw: null, account: null, signer: null };
  const ZERO32 = "0x" + "00".repeat(32);

  // ------------------------------------------------------------ ui helpers
  let busy = false;
  function log(msg, kind = "") { $("#log").prepend(el("div", { className: "line " + kind, textContent: new Date().toLocaleTimeString() + "  " + msg })); $("#last").textContent = msg; }
  function err(e) { log((e && (e.shortMessage || e.reason || e.message)) || String(e), "bad"); console.error(e); }
  async function run(label, fn) {
    if (busy) return log("Another action is running.", "bad");
    busy = true; document.body.classList.add("busy"); log(label + "…");
    try { await fn(); } catch (e) { err(e); } finally { busy = false; document.body.classList.remove("busy"); }
  }
  const short = (h) => h.slice(0, 8) + "…" + h.slice(-6);
  const store = {
    get(k, d) { try { const v = localStorage.getItem("qsk." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem("qsk." + k, JSON.stringify(v)); return true; } catch { return false; } },
  };
  const ns = () => `${S.chainId}.${C.contract.toLowerCase()}`;
  const tick = () => new Promise((r) => setTimeout(r, 30));

  // ------------------------------------------------------------ network
  async function init() {
    if (!E.isAddress(C.contract) || /^0x0{40}$/.test(C.contract)) log("config.js: contract address is not set yet.", "bad");
    S.ro = new E.JsonRpcProvider(C.rpc);
    S.chainId = Number((await S.ro.getNetwork()).chainId);
    $("#net").textContent = `${C.chainName} · chain ${S.chainId}`;
    S.c = new E.Contract(C.contract, ABI, S.ro);
    try { const [ms, win] = await Promise.all([S.c.MAX_SUPPLY(), S.c.RESERVE_WINDOW()]); S.maxSupply = Number(ms); S.window = Number(win); }
    catch (e) { S.maxSupply = 10000; S.window = 7200; log("Could not read the contract (wrong address or chain?).", "bad"); }
    $("#cinfo").textContent = C.contract;
    renderTokens();
  }
  async function connect() {
    if (!window.ethereum) throw new Error("No wallet found. Install a browser wallet.");
    const bp = new E.BrowserProvider(window.ethereum);
    await bp.send("eth_requestAccounts", []);
    const hexId = "0x" + S.chainId.toString(16);
    if (Number((await bp.getNetwork()).chainId) !== S.chainId) {
      try { await bp.send("wallet_switchEthereumChain", [{ chainId: hexId }]); }
      catch (e) {
        if (e.code !== 4902 && !/Unrecognized/i.test(e.message || "")) throw e;
        await bp.send("wallet_addEthereumChain", [{ chainId: hexId, chainName: C.chainName, rpcUrls: [C.rpc],
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, ...(C.explorer ? { blockExplorerUrls: [C.explorer] } : {}) }]);
      }
    }
    S.signer = await new E.BrowserProvider(window.ethereum).getSigner(); S.account = await S.signer.getAddress();
    S.rw = S.c.connect(S.signer);
    $("#acct").textContent = short(S.account); $("#connect").textContent = "Connected";
    log("Wallet connected: " + S.account);
    refreshCredit();
  }
  const needWallet = () => { if (!S.rw) throw new Error("Connect your wallet first."); };
  const needMaster = () => { if (!S.master) throw new Error("Unlock or create your master secret first."); };
  async function sendTx(p, label) {
    const tx = await p; log(`${label}: sent ${short(tx.hash)}`);
    const rc = await tx.wait(); if (rc.status !== 1) throw new Error(label + " failed");
    log(`${label}: confirmed in block ${rc.blockNumber}`, "ok"); return rc;
  }

  // ------------------------------------------------------------ master secret
  function setMaster(hex) {
    S.master = hex; $("#fp").textContent = "fingerprint " + W.kk(W.utf("QSK.fp"), hex).slice(2, 12);
    $("#master-state").textContent = "unlocked"; $("#master-state").className = "pill ok";
    renderTokens();
  }
  function genMaster() {
    const m = E.hexlify(E.randomBytes(32)); $("#master").value = m; setMaster(m);
    log("New master secret created. Back it up now: if you lose it, vaulted tokens are locked forever.", "bad");
  }
  function downloadBackup() {
    needMaster();
    const blob = new Blob([JSON.stringify({ app: "qubit-skeletons", master: S.master, fingerprint: $("#fp").textContent }, null, 1)], { type: "application/json" });
    const a = el("a", { href: URL.createObjectURL(blob), download: "qubit-skeletons-master-backup.json" }); a.click(); URL.revokeObjectURL(a.href);
  }
  function unlock() {
    let v = $("#master").value.trim();
    try { if (v.startsWith("{")) v = JSON.parse(v).master; } catch {}
    if (!/^0x[0-9a-fA-F]{64}$/.test(v)) throw new Error("Master must be 32 bytes of hex (0x + 64 chars) or the backup JSON.");
    setMaster(v.toLowerCase()); log("Master unlocked.", "ok");
  }

  // ------------------------------------------------------------ keys
  const ksOf = (id, idx) => W.keySeed(S.master, id, idx);
  const rootCache = new Map();
  function rootOf(id, idx) { const k = `${S.master}:${id}:${idx}`; if (!rootCache.has(k)) rootCache.set(k, W.keygen(ksOf(id, idx)).root); return rootCache.get(k); }

  /** Index of the key currently holding `id`, or -1 if this master does not hold it. */
  async function findIndex(id) {
    const cur = await S.c.commitmentOf(id);
    if (cur === ZERO32) return -1;
    const hint = store.get(`idx.${ns()}.${id}`, 0);
    for (let i = hint; i < hint + 200; i++) {
      if ((await S.c.commitmentFor(id, rootOf(id, i))) === cur) { store.set(`idx.${ns()}.${id}`, i); return i; }
      if (i % 4 === 0) await tick();
    }
    return -1;
  }

  /** One key signs exactly one digest. The signed call is persisted BEFORE it is sent and re-sent unchanged on retry. */
  async function signedCall(id, idx, action, target, method, extra) {
    needWallet();
    const k = `signed.${ns()}.${id}.${idx}`;
    let rec = store.get(k, null);
    if (rec) {
      if (rec.method !== method || rec.target !== target) {
        throw new Error(`Key #${idx} of token ${id} already signed a different action (${rec.method}). Re-send that one first; signing again would weaken the key.`);
      }
      log("This key already signed this exact action; re-sending the stored signature.");
    } else {
      const rand = E.hexlify(E.randomBytes(32));
      const cur = await S.c.commitmentOf(id);
      const digest = await S.c.messageDigest(action, id, cur, target, rand);
      const { pkSeed, sig } = W.sign(ksOf(id, idx), digest);
      rec = { method, target, rand, pkSeed, sig, extra };
      if (!store.set(k, rec)) throw new Error("Cannot persist the signature record (browser storage blocked). Nothing was sent.");
    }
    return rec;
  }

  // ------------------------------------------------------------ data
  async function fetchData(id) {
    const g = async (p, t) => { const r = await fetch(`${C.dataBase}/${p}`); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return t === "bin" ? new Uint8Array(await r.arrayBuffer()) : t === "txt" ? (await r.text()).trim() : r.json(); };
    const [png, proof, tproof, traits] = await Promise.all([g(`png/${id}.png`, "bin"), g(`proof/${id}.json`), g(`traitproof/${id}.json`), g(`traitbytes/${id}.txt`, "txt")]);
    return { png, proof, tproof, traits };
  }
  async function isFree(id) { try { await S.c.ownerOf(id); return false; } catch { return true; } }

  // ------------------------------------------------------------ mint
  async function doMint() {
    needWallet(); needMaster();
    const id = Number($("#mint-id").value);
    if (!Number.isInteger(id) || id < 0 || id >= S.maxSupply) throw new Error("Token id out of range.");
    if (!(await isFree(id))) throw new Error("Token " + id + " is already minted.");
    const nonce = Number($("#mint-nonce").value || 0);
    const root = rootOf(id, 0), salt = W.saltFor(S.master, id, nonce), h = W.reservationHash(id, root, salt);
    const data = await fetchData(id);
    let at = Number(await S.c.reservedAt(h));
    if (at === 0) { const rc = await sendTx(S.rw.reserve(h), "reserve"); at = rc.blockNumber; }
    let now = await S.ro.getBlockNumber();
    if (now > at + S.window) throw new Error("This reservation expired. Increase 'salt nonce' and try again.");
    while (now <= at) { log("Waiting one block before reveal…"); await new Promise((r) => setTimeout(r, 1500)); now = await S.ro.getBlockNumber(); }
    await sendTx(S.rw.mint(id, data.png, data.proof, data.traits, data.tproof, root, salt), "mint");
    store.set(`idx.${ns()}.${id}`, 0); addToken(id); log(`Skeleton #${id} is in your vault.`, "ok");
  }
  async function randomFree() {
    for (let i = 0; i < 40; i++) { const id = Math.floor(Math.random() * S.maxSupply); if (await isFree(id)) { $("#mint-id").value = id; return; } }
    throw new Error("Could not find a free id quickly. Type one.");
  }

  // ------------------------------------------------------------ tokens
  const tokenList = () => store.get(`tokens.${ns()}`, []);
  function addToken(id) { const t = tokenList(); if (!t.includes(id)) { t.push(id); store.set(`tokens.${ns()}`, t); } renderTokens(); }
  function dropToken(id) { store.set(`tokens.${ns()}`, tokenList().filter((x) => x !== id)); renderTokens(); }
  async function addById() {
    needMaster(); const id = Number($("#add-id").value);
    const idx = await findIndex(id);
    if (idx < 0) throw new Error("This master secret does not hold token " + id + " in a vault.");
    addToken(id); log(`Token ${id} found at key index ${idx}.`, "ok");
  }
  function renderTokens() {
    const box = $("#tokens"); if (!box || !S.c) return; box.replaceChildren();
    const ids = tokenList();
    if (!ids.length) box.append(el("p", { className: "muted", textContent: "No tokens yet. Mint one, or add an id this master secret holds." }));
    for (const id of ids) {
      const img = el("img", { className: "px", alt: "#" + id }), actions = el("div", { className: "actions" });
      const st = el("div", { className: "muted", textContent: "loading…" }), ul = el("ul", { className: "traits" });
      const meta = el("div", { className: "meta" }, el("h3", { textContent: "Skeleton #" + id }), st, ul);
      box.append(el("div", { className: "card" }, img, meta, actions));
      loadToken(id, img, st, ul, actions);
    }
  }
  async function loadToken(id, img, st, ul, actions) {
    try {
      const j = JSON.parse(atob((await S.c.tokenURI(id)).split(",")[1])); img.src = j.image;
      j.attributes.forEach((a) => ul.append(el("li", { textContent: `${a.trait_type}: ${a.value}` })));
      const vaulted = await S.c.isVaulted(id);
      st.textContent = vaulted ? "In vault" : "Unvaulted (plain ERC-721, not protected)";
      if (!vaulted) return;
      const [live, l] = await S.c.activeListing(id);
      if (live) st.textContent += ` · listed for ${E.formatEther(l.price)} ETH`;
      if (!S.master) { actions.append(el("span", { className: "muted", textContent: "Unlock master to manage" })); return; }
      const mk = (txt, fn) => el("button", { textContent: txt, onclick: () => run(txt + " #" + id, () => fn(id)) });
      actions.append(mk("Rotate key", rotateKey), mk("Send to key", sendToKey), mk("List", listToken), mk("Unvault", unvaultToken));
    } catch (e) { st.textContent = "could not load: " + ((e && e.shortMessage) || e.message); }
  }

  async function holdIdx(id) { const idx = await findIndex(id); if (idx < 0) throw new Error("This master does not hold token " + id + "."); return idx; }
  const after = (id, idx) => { store.set(`idx.${ns()}.${id}`, idx + 1); renderTokens(); };

  async function rotateKey(id) {
    const idx = await holdIdx(id), newRoot = rootOf(id, idx + 1);
    const r = await signedCall(id, idx, A_TRANSFER, newRoot, "vaultTransfer", null);
    await sendTx(S.rw.vaultTransfer(id, newRoot, r.rand, r.pkSeed, r.sig), "vaultTransfer"); after(id, idx);
  }
  async function sendToKey(id) {
    const to = (prompt("Recipient's new key root (0x…64 hex), shown on their 'Receive' tab:") || "").trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(to)) throw new Error("Not a 32-byte root.");
    if (!(await S.c.canReceive(id, to))) throw new Error("The contract would not accept that root (already used?).");
    const idx = await holdIdx(id);
    const r = await signedCall(id, idx, A_TRANSFER, to, "vaultTransfer", null);
    await sendTx(S.rw.vaultTransfer(id, to, r.rand, r.pkSeed, r.sig), "vaultTransfer"); dropToken(id);
  }
  async function unvaultToken(id) {
    const to = (prompt("Release to ordinary address (permanent, removes quantum protection):", S.account) || "").trim();
    if (!E.isAddress(to)) throw new Error("Not an address.");
    if (!confirm("Unvault token " + id + " to " + to + "? It is marked as having left the vault forever.")) return;
    const idx = await holdIdx(id), target = E.zeroPadValue(to, 32);
    const r = await signedCall(id, idx, A_UNVAULT, target, "unvault", to);
    await sendTx(S.rw.unvault(id, r.extra, r.rand, r.pkSeed, r.sig), "unvault"); dropToken(id);
  }
  async function listToken(id) {
    const priceStr = prompt("Price in ETH:"); if (!priceStr) return;
    const price = E.parseEther(priceStr);
    const payout = (prompt("Payout address:", S.account) || "").trim(); if (!E.isAddress(payout)) throw new Error("Bad payout address.");
    const expiry = BigInt(prompt("Expiry block (0 = none):", "0") || 0);
    const idx = await holdIdx(id), prev = store.get(`signed.${ns()}.${id}.${idx}`, null);
    let secret, t;
    if (prev && prev.method === "list") { secret = prev.extra.secret; t = { ...prev.extra.terms, price: BigInt(prev.extra.terms.price), expiryBlock: BigInt(prev.extra.terms.expiryBlock) }; }
    else { secret = E.hexlify(E.randomBytes(32)); t = { newRoot: rootOf(id, idx + 1), price, payout, expiryBlock: expiry, cancelHash: E.keccak256(secret) }; }
    const target = await S.c.listTarget(t);
    const ser = { secret, terms: { ...t, price: t.price.toString(), expiryBlock: t.expiryBlock.toString() } };
    const r = await signedCall(id, idx, A_LIST, target, "list", ser);
    const kept = store.get("cancel." + ns(), {}); kept[id] = secret; store.set("cancel." + ns(), kept);
    await sendTx(S.rw.list(id, t, r.rand, r.pkSeed, r.sig), "list"); after(id, idx);
    log(`Listed. Cancel secret (also saved in this browser): ${secret}`, "ok");
  }

  // ------------------------------------------------------------ market
  async function lookup() {
    const id = Number($("#m-id").value), box = $("#m-out"); box.replaceChildren();
    const [live, l] = await S.c.activeListing(id);
    if (!live) { box.append(el("p", { className: "muted", textContent: "Not listed (or the listing is no longer valid)." })); return; }
    box.append(el("p", { textContent: `#${id} · ${E.formatEther(l.price)} ETH · payout ${short(l.payout)} · ${l.expiryBlock ? "expires at block " + l.expiryBlock : "no expiry"}` }),
      el("button", { textContent: "Buy", onclick: () => run("buy #" + id, () => buy(id, l)) }));
  }
  async function freeIndex(id) { for (let i = 0; i < 200; i++) if (await S.c.canReceive(id, rootOf(id, i))) return i; throw new Error("No usable key index."); }
  async function buy(id, l) {
    needWallet(); needMaster(); const i = await freeIndex(id);
    await sendTx(S.rw.buy(id, rootOf(id, i), l.commitment, { value: l.price }), "buy");
    store.set(`idx.${ns()}.${id}`, i); addToken(id);
  }
  async function cancelListing() {
    needWallet(); const s = $("#c-secret").value.trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(s)) throw new Error("Cancel secret must be 32 bytes hex.");
    await sendTx(S.rw.cancel(s), "cancel");
  }
  async function refreshCredit() { if (!S.account) return; const c = await S.c.credit(S.account); $("#credit").textContent = E.formatEther(c) + " ETH"; $("#withdraw").disabled = c === 0n; }
  async function receiveRoot() {
    needMaster(); const id = Number($("#r-id").value);
    $("#r-out").textContent = rootOf(id, await freeIndex(id));
  }

  // ------------------------------------------------------------ wire up
  function wire() {
    const on = (id, fn, label) => $(id).addEventListener("click", () => run(label, fn));
    on("#connect", connect, "Connecting"); on("#gen", async () => genMaster(), "Creating master"); on("#unlock", async () => unlock(), "Unlocking");
    on("#backup", async () => downloadBackup(), "Backup"); on("#rand", randomFree, "Picking a free id"); on("#mint", doMint, "Minting");
    on("#add", addById, "Looking up token"); on("#lookup", lookup, "Looking up listing"); on("#cancel", cancelListing, "Cancelling");
    on("#withdraw", async () => { needWallet(); await sendTx(S.rw.withdraw(), "withdraw"); refreshCredit(); }, "Withdrawing");
    on("#recv", receiveRoot, "Deriving receive key");
    document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => {
      document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("on", x === b));
      document.querySelectorAll("section.tab").forEach((s) => { s.hidden = s.id !== b.dataset.tab; });
    }));
  }
  document.addEventListener("DOMContentLoaded", () => { wire(); init().catch(err); });
})();
