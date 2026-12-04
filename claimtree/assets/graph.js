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

    var nodeW = 116, nodeH = 42, colGap = 34, padX = 12, padY = 10, rowGap = 10;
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
        var path = el('path', {
          d: d,
          'class': 'g-edge' + ((r >= c.no || !box[r]) ? ' err' : '') + (c.refs.length > 1 ? ' multi' : ''),
          'data-from': r,
          'data-to': c.no
        });
        edgeLayer.appendChild(path);
      });
    });

    claims.forEach(function (c) {
      var b = box[c.no];
      var cls = 'g-node' + (c.dependent ? '' : ' indep') + (errSet[c.no] ? ' err' : warnSet[c.no] ? ' warn' : '');
      var g = el('g', { 'class': cls, transform: 'translate(' + b.x + ',' + b.y + ')' });
      g.appendChild(el('rect', { width: nodeW, height: nodeH, rx: 3 }));
      var t1 = el('text', { x: 10, y: 18, 'class': 'no' });
      t1.textContent = '청구항 ' + c.no;
      g.appendChild(t1);
      var t2 = el('text', { x: 10, y: 33, 'class': 'tag' });
      var refs = c.refs.filter(function (r) { return box[r]; });
      var refText;
      if (refs.length > 2) {
        var contiguous = refs.every(function (r, i) { return i === 0 || r === refs[i - 1] + 1; });
        refText = contiguous ? refs[0] + '–' + refs[refs.length - 1] : refs.join(',');
      } else {
        refText = refs.join(',');
      }
      var label = c.dependent ? (c.multi ? '다중 ← ' + refText : '종속 ← ' + refText) : '독립항';
      if (label.length > 17) label = label.slice(0, 16) + '…';
      t2.textContent = label;
      g.appendChild(t2);
      var title = el('title');
      title.textContent = '청구항 ' + c.no + (c.dependent ? ' (종속)' : ' (독립)') + '\n' + c.body.slice(0, 160);
      g.appendChild(title);
      g.addEventListener('mouseenter', function () { highlight(svg, c.no); });
      g.addEventListener('mouseleave', function () { clearHighlight(svg); });
      nodeLayer.appendChild(g);
    });
  }

  function highlight(svg, no) {
    svg.classList.add('dim');
    var edges = svg.querySelectorAll('.g-edge');
    for (var i = 0; i < edges.length; i++) {
      var e = edges[i];
      if (Number(e.getAttribute('data-to')) === Number(no) || Number(e.getAttribute('data-from')) === Number(no)) {
        e.classList.add('hot');
      }
    }
  }

  function clearHighlight(svg) {
    svg.classList.remove('dim');
    var edges = svg.querySelectorAll('.g-edge.hot');
    for (var i = 0; i < edges.length; i++) edges[i].classList.remove('hot');
  }

  root.ClaimGraph = { render: render };
})(typeof self !== 'undefined' ? self : this);
