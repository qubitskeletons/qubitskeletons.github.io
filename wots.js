// WOTS+ (Keccak-256, n=32, w=16, 67 chains). Browser port of tools/wots.mjs (needs global `ethers` v6).
(function (root) {
  const E = root.ethers;
  const u256 = (n) => E.zeroPadValue(E.toBeHex(n), 32);
  const b1 = (n) => E.toBeHex(n, 1);
  const kk = (...p) => E.keccak256(E.concat(p));
  const utf = (s) => E.toUtf8Bytes(s);
  const keySeed = (master, id, idx) => kk(utf("QSK.key"), master, u256(id), u256(idx));
  const pkSeedOf = (ks) => kk(utf("QSK.pkseed"), ks);
  const sk = (ks, i) => kk(ks, b1(i));
  function chain(pks, i, from, to, v) { for (let s = from; s < to; s++) v = kk(pks, b1(i), b1(s), v); return v; }
  function digits(m) {
    const d = [];
    for (const b of E.getBytes(m)) d.push(b >> 4, b & 15);
    const cs = d.reduce((a, x) => a + (15 - x), 0);
    d.push((cs >> 8) & 15, (cs >> 4) & 15, cs & 15);
    return d;
  }
  function keygen(ks) {
    const pks = pkSeedOf(ks), tips = [];
    for (let i = 0; i < 67; i++) tips.push(chain(pks, i, 0, 15, sk(ks, i)));
    return { pkSeed: pks, root: kk(pks, ...tips) };
  }
  function sign(ks, m) {
    const pks = pkSeedOf(ks);
    return { pkSeed: pks, sig: digits(m).map((d, i) => chain(pks, i, 0, d, sk(ks, i))) };
  }
  root.WOTS = { u256, kk, utf, keySeed, pkSeedOf, digits, keygen, sign,
    reservationHash: (id, r, salt) => kk(u256(id), r, salt),
    saltFor: (master, id, nonce) => kk(utf("QSK.salt"), master, u256(id), u256(nonce)) };
})(typeof window !== "undefined" ? window : globalThis);
