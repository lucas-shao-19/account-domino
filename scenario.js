const AccountDominoScenario = (() => {
  const LEAKED_PASSWORD_GROUP = 'A';

  const ACCOUNTS = Object.freeze([
    {
      id: 'main-email',
      name: 'Main Email',
      username: 'alex.rivera@example.test',
      password: 'Orbit!Maple27',
      passwordGroup: 'A',
      recoveryEmailId: 'backup-email',
      x: 500,
      y: 280
    },
    {
      id: 'game-account',
      name: 'Game Account',
      username: 'RiverArcade',
      password: 'Orbit!Maple27',
      passwordGroup: 'A',
      recoveryEmailId: null,
      x: 140,
      y: 120
    },
    {
      id: 'social-account',
      name: 'Social Account',
      username: 'alex.r',
      password: 'Cloudy-Pebble-8',
      passwordGroup: 'B',
      recoveryEmailId: 'main-email',
      x: 850,
      y: 100
    },
    {
      id: 'cloud-storage',
      name: 'Cloud Storage',
      username: 'alex.rivera@example.test',
      password: 'Cedar+Archive42',
      passwordGroup: 'C',
      recoveryEmailId: 'main-email',
      x: 850,
      y: 300
    },
    {
      id: 'study-platform',
      name: 'Study Platform',
      username: 'arivera.student',
      password: 'Study-Lantern-65',
      passwordGroup: 'D',
      recoveryEmailId: 'main-email',
      x: 140,
      y: 460
    },
    {
      id: 'backup-email',
      name: 'Backup Email',
      username: 'alex.backup@example.test',
      password: 'Backup-Kite-91',
      passwordGroup: 'E',
      recoveryEmailId: null,
      x: 500,
      y: 500
    },
    {
      id: 'forum-account',
      name: 'Forum Account',
      username: 'rivera_forum',
      password: 'Cloudy-Pebble-8',
      passwordGroup: 'B',
      recoveryEmailId: null,
      x: 850,
      y: 500
    }
  ].map(Object.freeze));

  const MAX_ADDED_ACCOUNTS = 12;

  function nextDemoSlot(accounts) {
    const ids = new Set(accounts.map(({ id }) => id));
    for (let slot = 0; slot < MAX_ADDED_ACCOUNTS; slot += 1) {
      if (!ids.has(`demo-${slot + 1}`)) return slot;
    }
    return -1;
  }

  function createDemoAccount(accounts, { name, passwordGroup, recoveryEmailId }) {
    const index = nextDemoSlot(accounts);
    const label = name.trim();
    const shared = accounts.find((account) => account.passwordGroup === passwordGroup);
    if (index < 0 || !label || label.length > 20 ||
        (passwordGroup && !shared) ||
        (recoveryEmailId && !accounts.some(({ id }) => id === recoveryEmailId))) {
      return null;
    }
    const id = `demo-${index + 1}`;
    return Object.freeze({
      id,
      name: label,
      username: `${id}@example.test`,
      password: shared?.password ?? `Demo-only-${index + 1}!`,
      passwordGroup: shared?.passwordGroup ?? id,
      recoveryEmailId: recoveryEmailId || null,
      x: 140 + (index % 4) * 240,
      y: 650 + Math.floor(index / 4) * 150
    });
  }

  function removeDemoAccount(accounts, accountId) {
    return accounts
      .filter(({ id }) => id !== accountId)
      .map((account) => account.recoveryEmailId === accountId
        ? Object.freeze({ ...account, recoveryEmailId: null })
        : account);
  }

  function validateScenario(accounts) {
    const errors = [];
    const ids = new Set();

    accounts.forEach((account, index) => {
      if (typeof account.name !== 'string' || account.name.trim() === '') {
        errors.push(`Account at index ${index} is missing a name.`);
      }

      if (typeof account.passwordGroup !== 'string' || account.passwordGroup.trim() === '') {
        errors.push(`Account at index ${index} is missing a password group.`);
      }

      if (!Number.isFinite(account.x) || !Number.isFinite(account.y)) {
        errors.push(`Account at index ${index} is missing numeric coordinates.`);
      }

      if (ids.has(account.id)) {
        errors.push(`Duplicate account id "${account.id}" at index ${index}.`);
      } else {
        ids.add(account.id);
      }
    });

    accounts.forEach((account) => {
      if (account.recoveryEmailId !== null && !ids.has(account.recoveryEmailId)) {
        errors.push(`Account "${account.id}" references unknown recovery email "${account.recoveryEmailId}".`);
      }
    });

    return { valid: errors.length === 0, errors };
  }

  return Object.freeze({
    ACCOUNTS,
    LEAKED_PASSWORD_GROUP,
    MAX_ADDED_ACCOUNTS,
    nextDemoSlot,
    createDemoAccount,
    removeDemoAccount,
    validateScenario
  });
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = AccountDominoScenario;
}

if (typeof window !== 'undefined') {
  window.AccountDominoScenario = AccountDominoScenario;
}
