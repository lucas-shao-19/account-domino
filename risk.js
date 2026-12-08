const AccountDominoRisk = (() => {
  function assessRisk(accounts, reportedIds) {
    const neighbors = new Map(accounts.map(({ id }) => [id, new Set()]));
    const recoveryEdges = [];
    const groups = new Map();
    for (const { id, recoveryEmailId, passwordGroup } of accounts) {
      if (neighbors.has(recoveryEmailId)) {
        recoveryEdges.push({ from: recoveryEmailId, to: id });
        neighbors.get(id).add(recoveryEmailId);
        neighbors.get(recoveryEmailId).add(id);
      }
      const group = groups.get(passwordGroup) ?? [];
      for (const peer of group) {
        neighbors.get(id).add(peer);
        neighbors.get(peer).add(id);
      }
      group.push(id);
      groups.set(passwordGroup, group);
    }
    const sources = [...reportedIds].filter((id) => neighbors.has(id));
    const distance = new Map(sources.map((id) => [id, 0]));
    const queue = [...sources];
    for (const id of queue) {
      for (const neighbor of neighbors.get(id)) {
        if (!distance.has(neighbor)) {
          distance.set(neighbor, distance.get(id) + 1);
          queue.push(neighbor);
        }
      }
    }
    return { sources, distance, recoveryEdges };
  }

  function recoveryTargets(accounts, assessment, method) {
    if (method === 'all') return accounts.filter(({ id }) => assessment.distance.has(id));
    const sourceIds = new Set(assessment.sources);
    const groups = new Set(accounts.filter(({ id }) => sourceIds.has(id)).map(({ passwordGroup }) => passwordGroup));
    return accounts.filter(({ passwordGroup }) => groups.has(passwordGroup));
  }

  function applyRecovery(accounts, assessment, method, replacements) {
    const targets = recoveryTargets(accounts, assessment, method);
    const existing = new Set(accounts.map(({ password }) => password));
    const passwords = new Map();
    for (const { id } of targets) {
      const password = replacements.get(id);
      if (typeof password !== 'string' || !password.trim() || password.length > 128 || existing.has(password)) {
        return { invalidId: id };
      }
      existing.add(password);
      passwords.set(id, password);
    }
    return { accounts: accounts.map((account) => {
      if (!passwords.has(account.id)) return account;
      const version = (account.passwordVersion ?? 0) + 1;
      return Object.freeze({
        ...account,
        passwordVersion: version,
        passwordGroup: `replacement:${account.id}:${version}`,
        password: passwords.get(account.id)
      });
    }) };
  }

  return Object.freeze({ assessRisk, recoveryTargets, applyRecovery });
})();

if (typeof module !== 'undefined' && module.exports) module.exports = AccountDominoRisk;
if (typeof window !== 'undefined') window.AccountDominoRisk = AccountDominoRisk;
