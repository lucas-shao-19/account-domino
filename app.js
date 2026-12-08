(() => {
  const { ACCOUNTS, nextDemoSlot, createDemoAccount, removeDemoAccount } = window.AccountDominoScenario;
  const { setLanguage, t, accountName } = window.AccountDominoLanguage;
  const { assessRisk, recoveryTargets, applyRecovery } = window.AccountDominoRisk;
  const { createGraphViewModel, renderAccountGraph } = window.AccountDominoGraph;
  const byId = (id) => document.getElementById(id);
  const accountsById = new Map(ACCOUNTS.map((account) => [account.id, account]));
  const accounts = () => [...accountsById.values()];
  const reported = new Set();
  const positions = new Map();
  let assessment = assessRisk(accounts(), reported);
  let selected = ACCOUNTS[0].id;
  let chinese = new URLSearchParams(window.location.search).get('lang') === 'zh';
  let passwordVisible = false;
  let updateGraphRelationships;

  const landing = byId('landing');
  const workspace = byId('workspace');
  const hero = landing.querySelector('.hero');
  const workspaceContent = workspace.querySelector('.workspace-content');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let openingAnimation;
  const graph = byId('workspace-graph');
  const details = byId('account-details-popover');
  const deleteDialog = byId('delete-account-dialog');
  let deleteTarget = null;
  const recovery = byId('recovery-dialog');
  const recoveryForm = byId('recovery-form');
  const passwordFields = byId('new-password-fields');
  const recoveryError = byId('recovery-error');
  const add = byId('add-account-dialog');
  const addForm = byId('add-account-form');
  const resetLayout = byId('reset-layout');

  function riskOf(id) {
    const distance = assessment.distance.get(id);
    if (distance === undefined) return 'safe';
    return distance <= 1 ? 'direct' : 'indirect';
  }

  function riskLabel(id) {
    if (reported.has(id)) return t('Password leaked', '密码已泄露');
    const risk = riskOf(id);
    if (risk === 'direct') return t('Direct risk', '直接风险');
    if (risk === 'indirect') return t('Indirect risk', '间接风险');
    return t('Account safe', '账户安全');
  }

  function describeRisk(id) {
    if (reported.has(id)) return t('Password exposure was reported for this account.', '此账户已标记为密码泄露。');
    const distance = assessment.distance.get(id);
    if (distance === 1) return t('Directly connected to a reported account.', '此账户与已标记泄露的账户直接相连。');
    if (distance > 1) return t(`${distance} links from the nearest report.`, `此账户距离最近的泄露来源有 ${distance} 条连线。`);
    return t('No active risk in this workspace.', '此账户目前没有关联到已标记的风险。');
  }

  const accountList = (items) => items.map(accountName).join(t(', ', '、'));

  function renderPassword() {
    const value = accountsById.get(selected).password;
    byId('credential-password').textContent = passwordVisible ? value : '••••••••••••';
    byId('credential-password').setAttribute('aria-label', passwordVisible ? value : t('Password hidden', '密码已隐藏'));
    byId('toggle-password').textContent = passwordVisible ? t('Hide password', '隐藏密码') : t('Show password', '显示密码');
  }

  function renderDetails() {
    const account = accountsById.get(selected);
    byId('credential-title').textContent = accountName(account);
    byId('credential-username').textContent = account.username;
    const recoveryAccount = accountsById.get(account.recoveryEmailId);
    byId('credential-recovery').textContent = recoveryAccount ? accountName(recoveryAccount) : t('None', '无');
    byId('report-leak').setAttribute('aria-pressed', String(reported.has(selected)));
    byId('mark-safe').setAttribute('aria-pressed', String(riskOf(selected) === 'safe'));
    byId('selected-risk').textContent = describeRisk(selected);
    renderPassword();
  }

  function closeDetails(restoreFocus = true) {
    if (details.hidden) return;
    details.hidden = true;
    passwordVisible = false;
    renderPassword();
    if (restoreFocus) graph.querySelector(`[data-account-id="${selected}"]`)?.focus();
  }

  function paintGraph() {
    for (const node of graph.querySelectorAll('.account-node')) {
      const id = node.dataset.accountId;
      node.dataset.risk = riskOf(id);
      node.classList.toggle('is-selected', id === selected);
      node.setAttribute('aria-label', `${accountName(accountsById.get(id))} · ${riskLabel(id)}`);
    }
  }

  function drawGraph() {
    const namedAccounts = accounts().map((account) => ({ ...account, name: accountName(account) }));
    const model = createGraphViewModel(namedAccounts, {
      reachableIds: [], leakedPasswordIds: [], pathsByAccount: {}, recoveryEdges: assessment.recoveryEdges
    }, selected, t);
    updateGraphRelationships = renderAccountGraph(graph, model, (id) => {
      selected = id;
      passwordVisible = false;
      renderSummary();
      details.hidden = false;
      byId('close-account-details').focus({ preventScroll: true });
    }, t, positions, () => { resetLayout.disabled = positions.size === 0; });
  }

  function renderSummary() {
    paintGraph();
    for (const risk of ['direct', 'indirect']) {
      const affected = accounts().filter(({ id }) => riskOf(id) === risk);
      byId(`${risk}-count`).textContent = affected.length;
      byId(`${risk}-accounts`).textContent = accountList(affected);
    }
    const account = accountsById.get(selected);
    byId('selected-account-name').textContent = account ? accountName(account) : t('No account selected', '未选择账户');
    byId('account-explanation').textContent = account ? describeRisk(selected) : '';
    byId('recovery-banner').hidden = assessment.sources.length === 0;
    const count = assessment.distance.size;
    byId('recovery-summary').textContent = t(`${count} affected account${count === 1 ? '' : 's'}`, `有 ${count} 个账户存在风险`);
    const atLimit = nextDemoSlot(accounts()) < 0;
    byId('add-account').disabled = atLimit;
    byId('add-account').textContent = atLimit ? t('Account limit reached', '已达到账号上限') : t('Add account', '添加账号');
    resetLayout.disabled = positions.size === 0;
    if (account) renderDetails();
  }

  function refresh(redraw = false) {
    assessment = assessRisk(accounts(), reported);
    const empty = accountsById.size === 0;
    byId('graph-empty').hidden = !empty;
    byId('workspace-graph-scroll').hidden = empty;
    byId('graph-scroll-hint').hidden = empty;
    if (redraw) drawGraph();
    renderSummary();
  }

  function registerStatus(leaked) {
    byId('recovery-confirmation').textContent = '';
    if (leaked) reported.add(selected);
    else reported.delete(selected);
    refresh();
    byId('status-live').textContent = `${accountName(accountsById.get(selected))} · ${describeRisk(selected)}`;
  }

  byId('report-leak').addEventListener('click', () => registerStatus(true));
  byId('mark-safe').addEventListener('click', () => registerStatus(false));
  byId('close-account-details').addEventListener('click', () => closeDetails());
  byId('toggle-password').addEventListener('click', () => {
    passwordVisible = !passwordVisible;
    renderPassword();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !details.hidden && !recovery.open && !add.open && !deleteDialog.open) {
      event.preventDefault();
      closeDetails();
    }
  });

  byId('open-delete-account').addEventListener('click', () => {
    const account = accountsById.get(selected);
    if (!account) return;
    deleteTarget = account.id;
    passwordVisible = false;
    renderPassword();
    const name = accountName(account);
    byId('delete-account-summary').textContent = t(
      `Remove ${name} and its connections from this workspace? Other accounts will be kept.`,
      `要从当前工作台移除「${name}」及其连线吗？其他账户会保留。`
    );
    deleteDialog.showModal();
  });
  byId('cancel-delete-account').addEventListener('click', () => deleteDialog.close());
  byId('delete-account-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const id = deleteTarget;
    const removed = accountsById.get(id);
    if (!deleteDialog.open || !removed) return;
    const before = accounts();
    const index = before.findIndex((account) => account.id === id);
    const remaining = removeDemoAccount(before, id);
    closeDetails(false);
    deleteDialog.close();
    deleteTarget = null;
    accountsById.delete(id);
    for (const account of remaining) accountsById.set(account.id, account);
    reported.delete(id);
    positions.delete(id);
    selected = remaining[Math.min(index, remaining.length - 1)]?.id ?? null;
    byId('recovery-confirmation').textContent = '';
    refresh(true);
    const name = accountName(removed);
    byId('status-live').textContent = t(`${name} was removed from the map.`, `已从关系图移除「${name}」。`);
    const next = selected && graph.querySelector(`[data-account-id="${selected}"]`);
    (next || byId('add-account')).focus();
  });

  function recoveryMethod() {
    return new FormData(recoveryForm).get('method');
  }

  function showTargets() {
    const targets = recoveryTargets(accounts(), assessment, recoveryMethod());
    byId('recovery-targets').textContent = t(
      `Passwords to update (${targets.length}): ${accountList(targets)}`,
      `将更新 ${targets.length} 个账户的密码：${accountList(targets)}`
    );
    const previous = new Map([...passwordFields.querySelectorAll('input')].map((input) => [input.name, input.value]));
    passwordFields.replaceChildren();
    for (const account of targets) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.id = `replacement-${account.id}`;
      input.name = account.id;
      input.type = 'password';
      input.required = true;
      input.maxLength = 128;
      input.autocomplete = 'new-password';
      input.value = previous.get(account.id) ?? '';
      label.htmlFor = input.id;
      label.textContent = t(`New password for ${accountName(account)}`, `${accountName(account)}的新密码`);
      passwordFields.append(label, input);
    }
    recoveryError.hidden = true;
  }

  byId('open-recovery').addEventListener('click', () => {
    closeDetails(false);
    recoveryForm.reset();
    showTargets();
    recovery.showModal();
  });
  byId('close-recovery').addEventListener('click', () => recovery.close());
  recovery.addEventListener('close', () => {
    passwordFields.replaceChildren();
    recoveryError.hidden = true;
  });
  recoveryForm.addEventListener('change', (event) => {
    if (event.target.name === 'method') showTargets();
  });
  recoveryForm.addEventListener('input', () => {
    recoveryError.hidden = true;
  });
  recoveryForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const method = recoveryMethod();
    if (!assessment.sources.length || !['targeted', 'all'].includes(method)) return;
    const passwords = new Map([...passwordFields.querySelectorAll('input')].map((input) => [input.name, input.value]));
    const result = applyRecovery(accounts(), assessment, method, passwords);
    if (result.invalidId) {
      recoveryError.textContent = t(
        'Choose a non-blank password that differs from all current passwords and the other new passwords.',
        '请输入非空的新密码，且不能与任何现有密码或其他新密码相同。'
      );
      recoveryError.hidden = false;
      byId(`replacement-${result.invalidId}`).focus();
      return;
    }
    for (const account of result.accounts) accountsById.set(account.id, account);
    const affected = passwords.size;
    reported.clear();
    recovery.close();
    // Keep existing circle elements during the color transition.
    refresh();
    updateConnections();
    const message = t(`Recovery complete. ${affected} local passwords updated.`, `恢复完成，已更新 ${affected} 个本地账户的密码。`);
    byId('status-live').textContent = message;
    byId('recovery-confirmation').textContent = message;
    byId('recovery-confirmation').focus({ preventScroll: true });
  });

  function updateConnections() {
    // Replace only the relationship paths after changed password groups; circles keep their transition.
    const updated = createGraphViewModel(accounts(), {
      reachableIds: [], leakedPasswordIds: [], pathsByAccount: {}, recoveryEdges: assessment.recoveryEdges
    }, selected);
    updateGraphRelationships(updated.edges);
  }

  byId('add-account').addEventListener('click', () => {
    closeDetails(false);
    addForm.reset();
    byId('add-account-error').hidden = true;
    const groups = byId('add-password-group');
    groups.replaceChildren(new Option(t('New unique password', '使用新的独立密码'), ''));
    for (const group of new Set(accounts().map(({ passwordGroup }) => passwordGroup))) {
      if (/^[A-E]$/.test(group)) groups.add(new Option(t(`Group ${group}`, `密码组 ${group}`), group));
    }
    const recoveryOptions = byId('add-recovery');
    recoveryOptions.replaceChildren(new Option(t('No recovery account', '无恢复账号'), ''));
    for (const account of accounts()) recoveryOptions.add(new Option(accountName(account), account.id));
    add.showModal();
  });
  byId('close-add-account').addEventListener('click', () => add.close());
  addForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const newAccount = createDemoAccount(accounts(), {
      name: byId('add-name').value,
      passwordGroup: byId('add-password-group').value,
      recoveryEmailId: byId('add-recovery').value
    });
    if (!newAccount) {
      const error = byId('add-account-error');
      error.textContent = t('Enter a fictional account name of 1–20 characters.', '请输入 1–20 个字符的虚构账号名称。');
      error.hidden = false;
      byId('add-name').focus();
      return;
    }
    accountsById.set(newAccount.id, newAccount);
    selected = newAccount.id;
    add.close();
    refresh(true);
    graph.querySelector(`[data-account-id="${selected}"]`)?.focus();
  });

  resetLayout.addEventListener('click', () => {
    positions.clear();
    refresh(true);
    byId('workspace-title').focus({ preventScroll: true });
  });

  function syncLocation() {
    const showWorkspace = window.location.hash === '#scenario';
    if (showWorkspace === !workspace.hidden) return;
    const animateEntry = showWorkspace && openingAnimation && !reducedMotion.matches;
    if (!showWorkspace) {
      if (add.open) add.close();
      if (recovery.open) recovery.close();
      if (deleteDialog.open) deleteDialog.close();
      closeDetails(false);
    }
    landing.hidden = showWorkspace;
    workspace.hidden = !showWorkspace;
    openingAnimation?.cancel();
    openingAnimation = undefined;
    document.querySelector('.site-shell').classList.toggle('workspace-open', showWorkspace);
    if (showWorkspace) refresh(true);
    byId(showWorkspace ? 'workspace-title' : 'explore-button').focus({ preventScroll: true });
    window.scrollTo(0, 0);
    if (animateEntry) {
      workspaceContent.animate([
        { opacity: 0.45, transform: 'translateY(9px) scale(.992)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' }
      ], { duration: 300, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    }
  }

  byId('explore-button').addEventListener('click', async () => {
    if (openingAnimation) return;
    if (reducedMotion.matches || typeof hero.animate !== 'function') {
      window.location.hash = 'scenario';
      return;
    }
    const startLocation = window.location.href;
    const animation = hero.animate([
      { opacity: 1, transform: 'scale(1)' },
      { opacity: 0.25, transform: 'scale(.985)' }
    ], { duration: 105, easing: 'cubic-bezier(.4, 0, .85, .4)', fill: 'forwards' });
    openingAnimation = animation;
    try {
      await animation.finished;
    } catch {
      if (openingAnimation === animation) openingAnimation = undefined;
      return;
    }
    if (window.location.href === startLocation || window.location.hash === '#scenario') {
      window.location.hash = 'scenario';
      syncLocation();
    } else {
      animation.cancel();
      openingAnimation = undefined;
    }
  });
  window.addEventListener('hashchange', syncLocation);
  for (const button of document.querySelectorAll('[data-language]')) {
    button.addEventListener('click', () => {
      chinese = !chinese;
      setLanguage(chinese);
      if (window.location.protocol !== 'file:') {
        const url = new URL(window.location.href);
        if (chinese) url.searchParams.set('lang', 'zh');
        else url.searchParams.delete('lang');
        window.history.replaceState(null, '', url);
      }
      byId('recovery-confirmation').textContent = '';
      if (!workspace.hidden) refresh(true);
    });
  }
  setLanguage(chinese);
  syncLocation();
})();
