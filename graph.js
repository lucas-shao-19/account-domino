const AccountDominoGraph = (() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const WIDTH = 1000;
  const RADIUS = 55;

  function routeEdge(from, to, bend, kind) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const distance = Math.hypot(dx, dy) || 1;
    const control = {
      x: (from.x + to.x) / 2 - dy * bend / distance,
      y: (from.y + to.y) / 2 + dx * bend / distance
    };
    const trim = (node, padding) => {
      const length = Math.hypot(control.x - node.x, control.y - node.y) || 1;
      const amount = Math.min((RADIUS + padding) / length, 1);
      return { x: node.x + (control.x - node.x) * amount, y: node.y + (control.y - node.y) * amount };
    };
    return { start: trim(from, 2), control, end: trim(to, kind === 'recovery' ? 8 : 2) };
  }

  function sampleRoute({ start, control, end }) {
    return Array.from({ length: 13 }, (_, index) => {
      const t = index / 12;
      const u = 1 - t;
      return {
        x: u * u * start.x + 2 * u * t * control.x + t * t * end.x,
        y: u * u * start.y + 2 * u * t * control.y + t * t * end.y
      };
    });
  }

  function crosses(a, b, c, d) {
    const side = (start, end, point) =>
      (end.x - start.x) * (point.y - start.y) - (end.y - start.y) * (point.x - start.x);
    return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
  }

  function chooseBends(model, positions, height) {
    const placed = [];
    return model.edges.map((edge) => {
      const from = positions.get(edge.from);
      const to = positions.get(edge.to);
      let best;
      for (const bend of [24, -24, 52, -52, 90, -90, 145, -145, 210, -210, 290, -290]) {
        const samples = sampleRoute(routeEdge(from, to, bend, edge.kind));
        let score = Math.abs(bend) / 80;
        for (const point of samples) {
          if (point.x < 12 || point.x > WIDTH - 12 || point.y < 12 || point.y > height - 12) score += 100;
          for (const [id, node] of positions) {
            if (id !== edge.from && id !== edge.to &&
                Math.hypot(point.x - node.x, point.y - node.y) < RADIUS + 12) score += 38;
          }
        }
        for (const previous of placed) {
          for (let i = 1; i < samples.length; i += 1) {
            const point = samples[i];
            if (previous.some((other) => Math.hypot(point.x - other.x, point.y - other.y) < 14)) score += 4;
            for (let j = 1; j < previous.length; j += 1) {
              if (crosses(samples[i - 1], point, previous[j - 1], previous[j])) score += 26;
            }
          }
        }
        if (!best || score < best.score) best = { bend, samples, score };
      }
      placed.push(best.samples);
      return best.bend;
    });
  }

  function createGraphViewModel(accounts, exposure, selectedAccountId, t = (english) => english) {
    const reachableIds = new Set(exposure.reachableIds);
    const leakedPasswordIds = new Set(exposure.leakedPasswordIds);
    const accountById = new Map(accounts.map((account) => [account.id, account]));

    const nodes = accounts.map((account) => {
      const reachable = reachableIds.has(account.id);
      const leakedPassword = leakedPasswordIds.has(account.id);
      const state = reachable ? 'reachable' : 'not reachable';

      return {
        ...account,
        reachable,
        leakedPassword,
        selected: account.id === selectedAccountId,
        accessibleLabel: t(`${account.name} account, ${state}${leakedPassword ? ', uses the leaked password' : ''}`,
          `${account.name}，${reachable ? '可到达' : '不可到达'}${leakedPassword ? '，仍使用泄露密码' : ''}`)
      };
    });

    const recoveryEdges = exposure.recoveryEdges.map((edge) => {
      const targetPath = exposure.pathsByAccount[edge.to];
      const viaIds = targetPath?.viaIds || [];
      const sourceIndex = viaIds.lastIndexOf(edge.from);
      const active = (
        targetPath?.kind === 'recovery'
        && sourceIndex >= 0
        && viaIds[sourceIndex + 1] === edge.to
      );

      return {
        ...edge,
        kind: 'recovery',
        active,
        label: `${accountById.get(edge.from).name} can reset ${accountById.get(edge.to).name}`
      };
    });

    const accountsByGroup = new Map();
    accounts.forEach((account) => {
      const group = accountsByGroup.get(account.passwordGroup) || [];
      group.push(account);
      accountsByGroup.set(account.passwordGroup, group);
    });

    const passwordEdges = [];
    accountsByGroup.forEach((groupAccounts, group) => {
      for (let start = 0; start < groupAccounts.length; start += 1) {
        for (let end = start + 1; end < groupAccounts.length; end += 1) {
          const from = groupAccounts[start];
          const to = groupAccounts[end];

          passwordEdges.push({
            from: from.id,
            to: to.id,
            kind: 'shared-password',
            group,
            active: leakedPasswordIds.has(from.id) && leakedPasswordIds.has(to.id),
            label: `${from.name} and ${to.name} share password group ${group}`
          });
        }
      }
    });

    return { nodes, edges: [...recoveryEdges, ...passwordEdges] };
  }

  function svgElement(name, attributes = {}) {
    const element = document.createElementNS(SVG_NS, name);
    Object.entries(attributes).forEach(([key, value]) => {
      element.setAttribute(key, String(value));
    });
    return element;
  }

  function appendText(parent, attributes, content) {
    const text = svgElement('text', attributes);
    text.textContent = content;
    parent.append(text);
    return text;
  }

  function renderAccountGraph(svg, model, onSelect, t, savedPositions, onLayoutChange) {
    svg.replaceChildren();
    const height = Math.max(600, ...model.nodes.map(({ y }) => y + 85));
    svg.setAttribute('viewBox', `0 0 ${WIDTH} ${height}`);
    svg.style.aspectRatio = `${WIDTH} / ${height}`;

    const positions = new Map(model.nodes.map(({ id, x, y }) => [id, savedPositions.get(id) ?? { x, y }]));
    let bends;
    let links;
    let routeFrame;
    const defs = svgElement('defs');
    const marker = svgElement('marker', {
      id: 'recovery-arrow',
      markerWidth: 9,
      markerHeight: 9,
      refX: 8,
      refY: 4.5,
      orient: 'auto',
      markerUnits: 'strokeWidth'
    });
    marker.append(svgElement('path', { d: 'M 0 0 L 9 4.5 L 0 9 z' }));
    defs.append(marker);
    svg.append(defs);

    const edgesGroup = svgElement('g', { class: 'graph-edges', 'aria-hidden': 'true' });
    function updateRelationships(edges) {
      cancelAnimationFrame(routeFrame);
      model.edges = edges;
      bends = chooseBends(model, positions, height);
      links = edges.map((edge, index) => {
        const path = svgElement('path', {
          class: `graph-edge graph-edge--${edge.kind}${edge.active ? ' is-active' : ''}`,
          'marker-end': edge.kind === 'recovery' ? 'url(#recovery-arrow)' : ''
        });
        const update = () => {
          const { start, control, end } = routeEdge(positions.get(edge.from), positions.get(edge.to), bends[index], edge.kind);
          path.setAttribute('d', `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`);
        };
        update();
        return { edge, update, path };
      });
      edgesGroup.replaceChildren(...links.map(({ path }) => path));
    }
    updateRelationships(model.edges);
    svg.append(edgesGroup);

    function settleRoutes() {
      onLayoutChange();
      cancelAnimationFrame(routeFrame);
      const target = chooseBends(model, positions, height);
      const original = [...bends];
      if (target.every((bend, index) => bend === original[index])) return;
      const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 170;
      const started = performance.now();
      function step(now) {
        if (!edgesGroup.isConnected) return;
        const time = duration ? Math.min(1, (now - started) / duration) : 1;
        const progress = 1 - (1 - time) ** 3;
        links.forEach(({ update }, index) => {
          bends[index] = original[index] + (target[index] - original[index]) * progress;
          update();
        });
        if (time < 1) routeFrame = requestAnimationFrame(step);
      }
      routeFrame = requestAnimationFrame(step);
    }

    const nodesGroup = svgElement('g', { class: 'graph-nodes' });
    model.nodes.forEach((node) => {
      const classes = [
        'account-node',
        node.reachable ? 'is-reachable' : 'is-unreachable',
        node.leakedPassword ? 'has-leaked-password' : '',
        node.selected ? 'is-selected' : ''
      ].filter(Boolean).join(' ');
      const control = svgElement('g', {
        class: classes,
        role: 'button',
        tabindex: '0',
        'aria-haspopup': 'dialog',
        'data-account-id': node.id,
        'aria-label': node.accessibleLabel
      });

      const updatePosition = (position) => control.setAttribute('transform', `translate(${position.x} ${position.y})`);
      updatePosition(positions.get(node.id));
      control.append(svgElement('circle', {
        class: 'account-node__surface',
        r: RADIUS
      }));
      control.append(svgElement('circle', {
        class: 'account-node__status',
        cy: -27,
        r: 4
      }));
      appendText(control, { class: 'account-node__name', y: 6, 'text-anchor': 'middle' }, node.name);

      const select = () => onSelect(node.id);
      enableDrag(svg, control, node.id, positions, savedPositions, height, (position) => {
        updatePosition(position);
        for (const { edge, update } of links) {
          if (edge.from === node.id || edge.to === node.id) update();
        }
      }, select, settleRoutes);
      control.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          select();
        }
      });
      nodesGroup.append(control);
    });
    svg.append(nodesGroup);
    for (const label of nodesGroup.querySelectorAll('.account-node__name')) {
      if (label.getComputedTextLength() > 96) {
        const words = label.textContent.split(/\s+/);
        if (words.length > 1) {
          label.replaceChildren();
          const middle = Math.ceil(words.length / 2);
          [words.slice(0, middle), words.slice(middle)].forEach((line, index) => {
            const span = svgElement('tspan', { x: 0, y: index ? 17 : -1 });
            span.textContent = line.join(' ');
            label.append(span);
            fitLabel(span);
          });
        } else {
          fitLabel(label);
        }
      }
    }
    return updateRelationships;
  }

  function fitLabel(label) {
    if (label.getComputedTextLength() <= 96) return;
    label.setAttribute('textLength', '96');
    label.setAttribute('lengthAdjust', 'spacingAndGlyphs');
  }

  function enableDrag(svg, control, id, positions, savedPositions, height, draw, select, onDrop) {
    let drag;
    let frame;
    let suppressClick = false;
    const bound = (value, max) => Math.max(RADIUS + 8, Math.min(max - RADIUS - 8, value));
    const apply = () => {
      frame = undefined;
      if (!drag?.target) return;
      const target = drag.target;
      // Keep neighboring circles selectable while one is being moved.
      if ([...positions].some(([other, point]) => other !== id &&
          Math.hypot(point.x - target.x, point.y - target.y) < RADIUS * 2 + 8)) return;
      positions.set(id, target);
      savedPositions.set(id, target);
      drag.moved = true;
      draw(target);
    };
    control.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0 || drag) return;
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const inverse = matrix.inverse();
      const start = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse);
      drag = { pointer: event.pointerId, x: event.clientX, y: event.clientY, inverse, start, origin: positions.get(id) };
      suppressClick = false;
      control.setPointerCapture(event.pointerId);
    });
    control.addEventListener('pointermove', (event) => {
      if (drag?.pointer !== event.pointerId) return;
      if (!suppressClick && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
      suppressClick = true;
      control.classList.add('is-dragging');
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(drag.inverse);
      drag.target = {
        x: bound(drag.origin.x + point.x - drag.start.x, WIDTH),
        y: bound(drag.origin.y + point.y - drag.start.y, height)
      };
      if (frame === undefined) frame = requestAnimationFrame(apply);
    });
    const stop = (event) => {
      if (drag?.pointer !== event.pointerId) return;
      if (frame !== undefined) {
        cancelAnimationFrame(frame);
        apply();
      }
      const { moved } = drag;
      drag = undefined;
      control.classList.remove('is-dragging');
      if (moved) onDrop();
    };
    control.addEventListener('pointerup', stop);
    control.addEventListener('pointercancel', stop);
    control.addEventListener('lostpointercapture', stop);
    control.addEventListener('click', (event) => {
      if (!suppressClick || event.detail === 0) select();
      suppressClick = false;
    });
  }

  return Object.freeze({ createGraphViewModel, renderAccountGraph });
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = AccountDominoGraph;
}

if (typeof window !== 'undefined') {
  window.AccountDominoGraph = AccountDominoGraph;
}
