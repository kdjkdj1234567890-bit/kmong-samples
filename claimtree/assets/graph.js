/* CLAIMTREE — 인용 구조 SVG 렌더러 (외부 라이브러리 없음) */
(function (root) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';

  function el(name, attrs) {
    var n = document.createElementNS(NS, name);
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }

  function render(svg, analyzed) {
    var claims = analyzed.claims || [];
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    if (!claims.length) return;

    var nodeW = 132, nodeH = 40, colGap = 52, padX = 14, padY = 12, rowGap = 14;
    var rowH = nodeH + rowGap;
    var maxDepth = 0;
    claims.forEach(function (c) { maxDepth = Math.max(maxDepth, c.depth || 0); });

    var width = padX * 2 + (maxDepth + 1) * nodeW + maxDepth * colGap;
    var height = padY * 2 + claims.length * rowH - rowGap;
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', '청구항 인용 구조: ' + analyzed.stats.total + '항, 독립항 ' + analyzed.stats.independent +
      '개, 최대 인용 깊이 ' + analyzed.stats.maxDepth + '단계');

    var box = {};
    claims.forEach(function (c, i) {
      box[c.no] = {
        x: padX + (c.depth || 0) * (nodeW + colGap),
        y: padY + i * rowH,
        c: c
      };
    });

    var errSet = {}, warnSet = {};
    (analyzed.issues || []).forEach(function (iss) {
      if (!iss.claim) return;
      if (iss.severity === 'error') errSet[iss.claim] = true;
      if (iss.severity === 'warn') warnSet[iss.claim] = true;
    });

    var edgeLayer = el('g');
    var nodeLayer = el('g');
    svg.appendChild(edgeLayer);
    svg.appendChild(nodeLayer);

    // edges: parent right -> child left
    claims.forEach(function (c) {
      var to = box[c.no];
      if (!to) return;
      c.refs.forEach(function (r) {
        var from = box[r];
        if (!from) return;
        var x1 = from.x + nodeW, y1 = from.y + nodeH / 2;
        var x2 = to.x, y2 = to.y + nodeH / 2;
        var dx = Math.max(18, (x2 - x1) * 0.55);
        var d;
        if (x2 >= x1) {
          d = 'M' + x1 + ' ' + y1 + ' C' + (x1 + dx) + ' ' + y1 + ',' + (x2 - dx) + ' ' + y2 + ',' + x2 + ' ' + y2;
        } else {
          // 같은 열/역방향(번호 오류)일 때: 왼쪽으로 우회
          var back = Math.max(18, (x1 - x2) * 0.4);
          d = 'M' + x1 + ' ' + y1 + ' C' + (x1 + 34) + ' ' + y1 + ',' + (x2 - 34) + ' ' + y2 + ',' + x2 + ' ' + y2;
        }
        var path = el('path', { d: d, 'class': 'g-edge' + ((r >= c.no || errSet[c.no]) ? ' err' : '') });
        edgeLayer.appendChild(path);
      });
    });

    claims.forEach(function (c) {
      var b = box[c.no];
      var cls = 'g-node' + (c.dependent ? '' : ' indep') + (errSet[c.no] ? ' err' : warnSet[c.no] ? ' warn' : '');
      var g = el('g', { 'class': cls, transform: 'translate(' + b.x + ',' + b.y + ')' });
      g.appendChild(el('rect', { width: nodeW, height: nodeH, rx: 3 }));
      var t1 = el('text', { x: 10, y: 17, 'class': 'no' });
      t1.textContent = '청구항 ' + c.no;
      g.appendChild(t1);
      var t2 = el('text', { x: 10, y: 31, 'class': 'tag' });
      var label = c.dependent ? (c.multi ? '다중 인용' : '종속') + ' ← ' + c.refs.filter(function (r) { return box[r]; }).join(',') : '독립항';
      if (label.length > 16) label = label.slice(0, 15) + '…';
      t2.textContent = label;
      g.appendChild(t2);
      var title = el('title');
      title.textContent = '청구항 ' + c.no + (c.dependent ? ' (종속)' : ' (독립)') + '\n' + c.body.slice(0, 160);
      g.appendChild(title);
      nodeLayer.appendChild(g);
    });
  }

  root.ClaimGraph = { render: render };
})(typeof self !== 'undefined' ? self : this);
