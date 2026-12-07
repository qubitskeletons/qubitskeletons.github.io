// Fill CONTRACT after deploying. Everything else can stay as is.
window.QSK_CONFIG = {
  rpc: "https://rpc.mainnet.chain.robinhood.com", // chain id is read from the RPC at runtime
  chainName: "Robinhood Chain",
  explorer: "",                                    // e.g. "https://explorer.mainnet.chain.robinhood.com" (optional)
  contract: "0x7d62AE00F1Ea256F2cdC44271Bf447f183b7a977",
  // Where png/<id>.png, proof/<id>.json, traitproof/<id>.json, traitbytes/<id>.txt are served from
  // (copy the whole data/ folder next to index.html, or point to a CDN / IPFS gateway).
  dataBase: "./data",
};
