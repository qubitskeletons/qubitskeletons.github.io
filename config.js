// Fill CONTRACT after deploying. Everything else can stay as is.
window.QSK_CONFIG = {
  rpc: "https://rpc.mainnet.chain.robinhood.com", // chain id is read from the RPC at runtime
  chainName: "Robinhood Chain",
  explorer: "",                                    // e.g. "https://explorer.mainnet.chain.robinhood.com" (optional)
  contract: "0xAdADd9D6DC7F932C1789c069E78e92A2E7065385",
  // Where png/<id>.png, proof/<id>.json, traitproof/<id>.json, traitbytes/<id>.txt are served from
  // (copy the whole data/ folder next to index.html, or point to a CDN / IPFS gateway).
  dataBase: "./data",
};
