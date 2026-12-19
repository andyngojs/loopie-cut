(() => {
  const registered = globalThis.LoopiePlatforms || {};

  function resolvePlatform(hostname = typeof location !== "undefined" ? location.hostname : "") {
    const adapters = Object.values(registered);
    for (const adapter of adapters) {
      if (adapter && typeof adapter.matchesHost === "function" && adapter.matchesHost(hostname)) {
        return adapter;
      }
    }
    return null;
  }

  const activePlatform = resolvePlatform();

  globalThis.LoopiePlatformRegistry = {
    resolvePlatform,
    getAll: () => ({ ...registered }),
  };

  if (activePlatform) {
    globalThis.LoopiePlatform = activePlatform;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { resolvePlatform };
  }
})();
