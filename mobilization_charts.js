(function (root) {
  "use strict";

  var YEARS = ["2014", "2018", "2022", "2026"];
  var SERIES_META = {
    kmt: { key: "kmt", label: "中國國民黨", shortLabel: "國民黨", color: "#2563eb", stroke: "#3b82f6", soft: "rgba(37, 99, 235, 0.22)" },
    dpp: { key: "dpp", label: "民主進步黨", shortLabel: "民進黨", color: "#16a34a", stroke: "#22c55e", soft: "rgba(22, 163, 74, 0.22)" },
    oth: { key: "oth", label: "其他／無黨籍", shortLabel: "其他／無黨", color: "#ea580c", stroke: "#f97316", soft: "rgba(234, 88, 12, 0.20)" },
    t: { key: "t", label: "投票率", shortLabel: "投票率", color: "#64748b", stroke: "#94a3b8", soft: "rgba(100, 116, 139, 0.20)" }
  };
  var OVERLAY_PALETTE = [
    "#2563eb", "#16a34a", "#dc2626", "#d97706", "#7c3aed",
    "#0891b2", "#db2777", "#65a30d", "#0284c7", "#ea580c",
    "#4f46e5", "#0d9488", "#be123c", "#ca8a04", "#9333ea",
    "#059669", "#e11d48", "#0369a1", "#b45309", "#6d28d9",
    "#15803d", "#1d4ed8"
  ];
  var PRESETS = {
    north: { label: "北北基桃", names: ["臺北市", "新北市", "基隆市", "桃園市"] },
    central: { label: "中彰投", names: ["臺中市", "彰化縣", "南投縣"] },
    south: { label: "雲嘉南高屏", names: ["雲林縣", "嘉義縣", "嘉義市", "臺南市", "高雄市", "屏東縣"] },
    east_islands: { label: "宜花東離島", names: ["宜蘭縣", "花蓮縣", "臺東縣", "澎湖縣", "金門縣", "連江縣"] }
  };
  var METRIC_LABELS = {
    mob: "催票率（得票／選舉人數）",
    eff: "有效票催票率（得票×有效率）",
    share: "得票率（得票／有效票）"
  };

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtPct(v) {
    return v == null || isNaN(v) ? "—" : Number(v).toFixed(2) + "%";
  }

  function fmtDelta(v) {
    if (v == null || isNaN(v)) return "—";
    var n = Number(v);
    return (n > 0 ? "+" : "") + n.toFixed(2) + "%";
  }

  function fmtInt(v) {
    if (v == null || isNaN(v)) return "—";
    return Math.round(Number(v)).toLocaleString("en-US");
  }

  function unpackBox(arr) {
    if (!arr || !arr.length) return null;
    return {
      n: arr[0],
      mean: arr[1],
      med: arr[2],
      q1: arr[3],
      q3: arr[4],
      wlo: arr[5],
      whi: arr[6],
      min: arr[7],
      min_v: arr[8],
      max: arr[9],
      max_v: arr[10],
      sd: arr[11],
      overall: arr[12],
      out: Array.isArray(arr[13]) ? arr[13] : []
    };
  }

  function getBox(county, year, metric, seriesKey) {
    var yrData = county && county.y && county.y[year];
    if (!yrData) return null;
    if (seriesKey === "t") return unpackBox(yrData.t);
    var group = yrData[metric];
    return group ? unpackBox(group[seriesKey]) : null;
  }

  function hasNominatedSeries(county, year, seriesKey) {
    if (seriesKey === "t") return true;
    var box = getBox(county, year, "mob", seriesKey);
    if (!box) return false;
    var candText = county.y[year] && county.y[year].cand && county.y[year].cand[seriesKey];
    if (candText && (candText === "無" || candText === "未提名") && box.overall === 0 && box.max === 0) {
      return false;
    }
    return !(box.overall === 0 && box.max === 0 && box.med === 0);
  }

  function partyColor(partyOrCamp) {
    if (partyOrCamp === "kmt" || String(partyOrCamp).indexOf("國民黨") >= 0) return SERIES_META.kmt.stroke;
    if (partyOrCamp === "dpp" || String(partyOrCamp).indexOf("進步黨") >= 0) return SERIES_META.dpp.stroke;
    if (partyOrCamp === "t") return SERIES_META.t.stroke;
    return SERIES_META.oth.stroke;
  }

  function svgEl(tag, attrs, textContent) {
    var node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (attrs[k] !== undefined && attrs[k] !== null) {
          node.setAttribute(k, String(attrs[k]));
        }
      });
    }
    if (textContent !== undefined) node.textContent = textContent;
    return node;
  }

  function clearEl(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function computeYMax(counties, metric, activeSeries, includeBoxes) {
    var maxVal = 55;
    counties.forEach(function (c) {
      YEARS.forEach(function (yr) {
        activeSeries.forEach(function (sk) {
          var b = getBox(c, yr, metric, sk);
          if (!b) return;
          if (b.overall > maxVal) maxVal = b.overall;
          if (includeBoxes) {
            if (b.whi > maxVal) maxVal = b.whi;
            if (b.max > maxVal) maxVal = b.max;
          }
        });
      });
    });
    return Math.min(100, Math.max(40, Math.ceil((maxVal + 4) / 10) * 10));
  }

  function mount(containerEl, data, options) {
    if (!containerEl || !data || !Array.isArray(data.counties)) return;
    options = options || {};

    var counties = data.counties.slice();
    var countyByName = {};
    counties.forEach(function (c) {
      countyByName[c.name] = c;
    });
    var sixNames = counties.filter(function (c) { return c.group === "six"; }).map(function (c) { return c.name; });
    var initialCounty = (options.initialCounty && countyByName[options.initialCounty])
      ? options.initialCounty
      : (counties[0] ? counties[0].name : "臺北市");

    var state = {
      subTab: "boxplot", // boxplot | delta | candidates
      mode: "six", // single | six | multi
      layout: "grid", // grid | overlay
      metric: "mob", // mob | eff | share
      overlaySeries: "kmt",
      singleCounty: initialCounty,
      selectedMulti: sixNames.slice(0, 4),
      series: { kmt: true, dpp: true, oth: true, t: false },
      layers: { box: true, line: true, outliers: true },
      detailCounty: initialCounty,
      detailYear: "2026",
      deltaRegion: "all",
      deltaSort: "default",
      deltaMetric: "mob",
      deltaSeries: { kmt: true, dpp: true, oth: true, t: true },
      candSearch: "",
      candRegion: "all",
      candSort: "default"
    };

    if (options.initialCounty && countyByName[options.initialCounty]) {
      state.mode = "single";
      state.singleCounty = options.initialCounty;
      state.detailCounty = options.initialCounty;
    }

    clearEl(containerEl);
    var shell = document.createElement("div");
    shell.className = "charts-shell";

    var tooltip = document.createElement("div");
    tooltip.className = "charts-tooltip";
    tooltip.hidden = true;

    function hideTooltip() {
      tooltip.hidden = true;
    }

    function showTooltip(clientX, clientY, htmlContent) {
      tooltip.innerHTML = htmlContent;
      tooltip.hidden = false;
      var shellRect = shell.getBoundingClientRect();
      var tipRect = tooltip.getBoundingClientRect();
      var x = clientX - shellRect.left + 14;
      var y = clientY - shellRect.top - 12;
      if (x + tipRect.width > shellRect.width - 12) {
        x = Math.max(10, clientX - shellRect.left - tipRect.width - 14);
      }
      if (y + tipRect.height > shellRect.height - 12) {
        y = Math.max(10, shellRect.height - tipRect.height - 12);
      }
      if (y < 8) y = 8;
      tooltip.style.left = x + "px";
      tooltip.style.top = y + "px";
    }

    var allCandidates2026 = [];
    var totElectorate2026 = 0;
    var totVotes2026 = 0;
    counties.forEach(function (c, cIdx) {
      var s = c.summary_2026 || {};
      totElectorate2026 += Number(s.electorate || 0);
      totVotes2026 += Number(s.total_votes || 0);
      (c.candidates_2026 || []).forEach(function (cand) {
        allCandidates2026.push({
          countyCode: c.code,
          countyName: c.name,
          countyShort: c.short,
          group: c.group,
          countyOrder: cIdx,
          no: cand.no,
          name: cand.name,
          party: cand.party,
          camp: cand.camp,
          votes: cand.votes,
          vote_share_pct: cand.vote_share_pct,
          mobilization_pct: cand.mobilization_pct,
          effective_mobilization_pct: cand.effective_mobilization_pct,
          turnout_pct: s.turnout_pct,
          elected: Boolean(cand.elected)
        });
      });
    });
    var natTurnout2026 = totElectorate2026 > 0 ? (totVotes2026 / totElectorate2026) * 100 : 0;

    function getActiveBoxCounties() {
      if (state.mode === "single") {
        return countyByName[state.singleCounty] ? [countyByName[state.singleCounty]] : counties.slice(0, 1);
      }
      if (state.mode === "six") {
        return counties.filter(function (c) { return c.group === "six"; });
      }
      var list = state.selectedMulti.map(function (n) { return countyByName[n]; }).filter(Boolean);
      return list;
    }

    function getActiveSeriesList() {
      var out = [];
      ["kmt", "dpp", "oth", "t"].forEach(function (k) {
        if (state.series[k]) out.push(k);
      });
      if (!out.length) out.push("kmt");
      return out;
    }

    function jumpToMapCounty(countyName) {
      if (typeof options.onJumpToMapCounty === "function") {
        options.onJumpToMapCounty(countyName);
      }
    }

    function buildHeader() {
      var hdr = document.createElement("section");
      hdr.className = "charts-hero";

      var titleRow = document.createElement("div");
      titleRow.className = "charts-hero-top";

      var hWrap = document.createElement("div");
      var h2 = document.createElement("h2");
      h2.className = "charts-title";
      h2.textContent = "2014–2026 縣市長催票率與開票互動圖表";
      var sub = document.createElement("p");
      sub.className = "charts-subtitle";
      sub.textContent = "依據中選會 2014、2018、2022、2026 投開票所村里彙整資料（100% 完票）。折線節點固定採全縣市聚合結果，盒狀圖橫線為村里中位數，不同縣市之間絕不以折線相連。";
      hWrap.appendChild(h2);
      hWrap.appendChild(sub);

      var kpis = document.createElement("div");
      kpis.className = "charts-kpi-row";
      [
        { label: "涵蓋縣市", val: "22 縣市（六都＋16縣市）" },
        { label: "2026 候選人", val: allCandidates2026.length + " 位" },
        { label: "2026 全國平均投票率", val: fmtPct(natTurnout2026) },
        { label: "資料來源", val: "中選會最終開票" }
      ].forEach(function (item) {
        var box = document.createElement("div");
        box.className = "charts-kpi-card";
        var l = document.createElement("span");
        l.className = "charts-kpi-label";
        l.textContent = item.label;
        var v = document.createElement("strong");
        v.className = "charts-kpi-val";
        v.textContent = item.val;
        box.appendChild(l);
        box.appendChild(v);
        kpis.appendChild(box);
      });

      titleRow.appendChild(hWrap);
      titleRow.appendChild(kpis);
      hdr.appendChild(titleRow);

      var subNav = document.createElement("div");
      subNav.className = "charts-subtabs";
      subNav.setAttribute("role", "tablist");
      subNav.setAttribute("aria-label", "互動圖表視圖");
      [
        { id: "boxplot", label: "📊 歷屆盒狀圖 × 全縣聚合折線（2014–2026）" },
        { id: "delta", label: "📈 2022 vs 2026 政黨催票率變化（22 縣市）" },
        { id: "candidates", label: "📋 2026 全台 " + allCandidates2026.length + " 位候選人總表" }
      ].forEach(function (tab) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "charts-subtab-btn" + (state.subTab === tab.id ? " active" : "");
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", state.subTab === tab.id ? "true" : "false");
        btn.textContent = tab.label;
        btn.addEventListener("click", function () {
          state.subTab = tab.id;
          render();
        });
        subNav.appendChild(btn);
      });

      hdr.appendChild(subNav);
      return hdr;
    }

    function makeTooltipHtml(county, year, metric, seriesKey, box, outlierPair) {
      var candMap = (county.y[year] && county.y[year].cand) || {};
      var candText = seriesKey === "t" ? "全縣投票率（含無效票）" : (candMap[seriesKey] || "—");
      var sMeta = SERIES_META[seriesKey];
      var lines = [
        '<div class="charts-tip-head"><strong>' + esc(county.name) + " · " + esc(year) + " 年</strong><span>" + esc(sMeta.shortLabel) + "</span></div>",
        '<div class="charts-tip-cand">' + esc(candText) + "</div>",
        '<div class="charts-tip-grid">',
        "<span>全縣聚合結果</span><strong>" + esc(fmtPct(box.overall)) + "</strong>",
        "<span>村里中位數</span><strong>" + esc(fmtPct(box.med)) + "</strong>",
        "<span>村里算術平均</span><strong>" + esc(fmtPct(box.mean)) + "</strong>",
        "<span>Q1 – Q3（IQR）</span><strong>" + esc(fmtPct(box.q1)) + " – " + esc(fmtPct(box.q3)) + "</strong>",
        "<span>標準差 / 村里數</span><strong>" + esc(box.sd.toFixed(2)) + " / " + esc(box.n) + "</strong>",
        "<span>最高村里</span><strong>" + esc(box.max_v) + " (" + esc(fmtPct(box.max)) + ")</strong>",
        "<span>最低村里</span><strong>" + esc(box.min_v) + " (" + esc(fmtPct(box.min)) + ")</strong>",
        "</div>"
      ];
      if (outlierPair) {
        lines.push('<div class="charts-tip-outlier">離群村里：<strong>' + esc(outlierPair[1]) + "</strong>（" + esc(fmtPct(outlierPair[0])) + "）</div>");
      }
      return lines.join("");
    }

    function createBoxplotSvg(county, metric, activeSeries, isLarge) {
      var width = isLarge ? 780 : 460;
      var height = isLarge ? 380 : 270;
      var pad = { top: 22, right: 20, bottom: 38, left: 46 };
      var plotW = width - pad.left - pad.right;
      var plotH = height - pad.top - pad.bottom;
      var yMax = computeYMax([county], metric, activeSeries, state.layers.box);
      var yFn = function (val) {
        var clamped = Math.max(0, Math.min(yMax, Number(val || 0)));
        return pad.top + plotH - (clamped / yMax) * plotH;
      };

      var svg = svgEl("svg", {
        class: "charts-svg",
        viewBox: "0 0 " + width + " " + height,
        role: "img",
        "aria-label": county.name + " 2014 至 2026 年村里盒狀圖與全縣聚合折線圖"
      });

      var stepY = yMax >= 80 ? 20 : 10;
      for (var tick = 0; tick <= yMax; tick += stepY) {
        var ty = yFn(tick);
        svg.appendChild(svgEl("line", {
          x1: pad.left,
          x2: width - pad.right,
          y1: ty,
          y2: ty,
          class: "charts-grid-line"
        }));
        svg.appendChild(svgEl("text", {
          x: pad.left - 8,
          y: ty + 4,
          "text-anchor": "end",
          class: "charts-axis-label"
        }, tick + "%"));
      }

      var colW = plotW / YEARS.length;
      YEARS.forEach(function (yr, yIdx) {
        var cx = pad.left + colW * (yIdx + 0.5);
        if (state.detailCounty === county.name && state.detailYear === yr) {
          svg.appendChild(svgEl("rect", {
            x: pad.left + colW * yIdx + 4,
            y: pad.top,
            width: Math.max(10, colW - 8),
            height: plotH,
            rx: 8,
            class: "charts-year-highlight"
          }));
        }
        svg.appendChild(svgEl("line", {
          x1: cx,
          x2: cx,
          y1: pad.top,
          y2: pad.top + plotH,
          class: "charts-year-guide"
        }));
        var yrLbl = svgEl("text", {
          x: cx,
          y: height - 12,
          "text-anchor": "middle",
          class: "charts-axis-year" + (yr === "2026" ? " is-2026" : "")
        }, yr + " 年");
        svg.appendChild(yrLbl);
      });

      var nSeries = activeSeries.length;
      var slotSpread = Math.min(colW * 0.68, nSeries * (isLarge ? 26 : 18));
      var boxW = Math.max(8, Math.min(20, (slotSpread / Math.max(1, nSeries)) * 0.62));

      function xOffsetFor(sIdx) {
        if (nSeries === 1) return 0;
        return ((sIdx - (nSeries - 1) / 2) / Math.max(1, nSeries - 1)) * slotSpread * 0.65;
      }

      // Draw boxplots first
      if (state.layers.box) {
        activeSeries.forEach(function (sk, sIdx) {
          var meta = SERIES_META[sk];
          var dx = xOffsetFor(sIdx);
          YEARS.forEach(function (yr, yIdx) {
            if (!hasNominatedSeries(county, yr, sk)) return;
            var box = getBox(county, yr, metric, sk);
            if (!box) return;
            var cx = pad.left + colW * (yIdx + 0.5) + dx;
            var yWlo = yFn(box.wlo);
            var yWhi = yFn(box.whi);
            var yQ1 = yFn(box.q1);
            var yQ3 = yFn(box.q3);
            var yMed = yFn(box.med);

            var g = svgEl("g", { class: "charts-box-group" });
            g.appendChild(svgEl("line", {
              x1: cx, x2: cx, y1: yWhi, y2: yWlo,
              stroke: meta.stroke, "stroke-width": 1.6, "stroke-dasharray": "3 2"
            }));
            g.appendChild(svgEl("line", {
              x1: cx - boxW * 0.38, x2: cx + boxW * 0.38, y1: yWhi, y2: yWhi,
              stroke: meta.stroke, "stroke-width": 1.6
            }));
            g.appendChild(svgEl("line", {
              x1: cx - boxW * 0.38, x2: cx + boxW * 0.38, y1: yWlo, y2: yWlo,
              stroke: meta.stroke, "stroke-width": 1.6
            }));
            g.appendChild(svgEl("rect", {
              x: cx - boxW / 2,
              y: Math.min(yQ3, yQ1),
              width: boxW,
              height: Math.max(2, Math.abs(yQ1 - yQ3)),
              rx: 2,
              fill: meta.soft,
              stroke: meta.stroke,
              "stroke-width": 1.7
            }));
            g.appendChild(svgEl("line", {
              x1: cx - boxW / 2, x2: cx + boxW / 2, y1: yMed, y2: yMed,
              stroke: meta.stroke, "stroke-width": 2.4
            }));

            g.addEventListener("mousemove", function (ev) {
              showTooltip(ev.clientX, ev.clientY, makeTooltipHtml(county, yr, metric, sk, box, null));
            });
            g.addEventListener("mouseleave", hideTooltip);
            g.addEventListener("click", function () {
              state.detailCounty = county.name;
              state.detailYear = yr;
              renderDetailStrip();
            });
            svg.appendChild(g);

            if (state.layers.outliers && box.out.length) {
              box.out.forEach(function (pair) {
                var dot = svgEl("circle", {
                  cx: cx,
                  cy: yFn(pair[0]),
                  r: isLarge ? 3.2 : 2.5,
                  fill: "none",
                  stroke: meta.stroke,
                  "stroke-width": 1.4,
                  opacity: 0.85,
                  class: "charts-outlier-dot"
                });
                dot.addEventListener("mousemove", function (ev) {
                  showTooltip(ev.clientX, ev.clientY, makeTooltipHtml(county, yr, metric, sk, box, pair));
                });
                dot.addEventListener("mouseleave", hideTooltip);
                svg.appendChild(dot);
              });
            }
          });
        });
      }

      // Draw county-wide aggregate line chart (strictly yFn(b.overall)!)
      if (state.layers.line) {
        activeSeries.forEach(function (sk, sIdx) {
          var meta = SERIES_META[sk];
          var dx = state.layers.box ? xOffsetFor(sIdx) : 0;
          var segments = [];
          var currentSeg = [];
          YEARS.forEach(function (yr, yIdx) {
            if (!hasNominatedSeries(county, yr, sk)) {
              if (currentSeg.length) {
                segments.push(currentSeg);
                currentSeg = [];
              }
              return;
            }
            var box = getBox(county, yr, metric, sk);
            if (!box) return;
            currentSeg.push({
              yr: yr,
              box: box,
              x: pad.left + colW * (yIdx + 0.5) + dx,
              y: yFn(box.overall)
            });
          });
          if (currentSeg.length) segments.push(currentSeg);

          segments.forEach(function (seg) {
            if (seg.length >= 2) {
              var d = seg.map(function (pt, idx) {
                return (idx === 0 ? "M" : "L") + pt.x.toFixed(1) + " " + pt.y.toFixed(1);
              }).join(" ");
              svg.appendChild(svgEl("path", {
                d: d,
                fill: "none",
                stroke: meta.stroke,
                "stroke-width": isLarge ? 2.8 : 2.3,
                "stroke-linecap": "round",
                "stroke-linejoin": "round",
                "stroke-dasharray": sk === "t" ? "5 4" : null
              }));
            }
            seg.forEach(function (pt) {
              var node = svgEl("circle", {
                cx: pt.x,
                cy: pt.y,
                r: isLarge ? 5.2 : 4.2,
                fill: meta.stroke,
                stroke: "#0f172a",
                "stroke-width": 1.6,
                class: "charts-line-node"
              });
              node.addEventListener("mousemove", function (ev) {
                showTooltip(ev.clientX, ev.clientY, makeTooltipHtml(county, pt.yr, metric, sk, pt.box, null));
              });
              node.addEventListener("mouseleave", hideTooltip);
              node.addEventListener("click", function () {
                state.detailCounty = county.name;
                state.detailYear = pt.yr;
                renderDetailStrip();
              });
              svg.appendChild(node);

              if (isLarge || activeSeries.length <= 2) {
                svg.appendChild(svgEl("text", {
                  x: pt.x,
                  y: Math.max(pad.top + 10, pt.y - 8),
                  "text-anchor": "middle",
                  fill: meta.stroke,
                  class: "charts-point-val"
                }, pt.box.overall.toFixed(1) + "%"));
              }
            });
          });
        });
      }

      return svg;
    }

    function createOverlaySvg(targetCounties, metric, seriesKey) {
      var width = 920;
      var height = 430;
      var pad = { top: 26, right: 26, bottom: 42, left: 48 };
      var plotW = width - pad.left - pad.right;
      var plotH = height - pad.top - pad.bottom;
      var yMax = computeYMax(targetCounties, metric, [seriesKey], state.layers.box);
      var yFn = function (val) {
        var clamped = Math.max(0, Math.min(yMax, Number(val || 0)));
        return pad.top + plotH - (clamped / yMax) * plotH;
      };

      var svg = svgEl("svg", {
        class: "charts-svg",
        viewBox: "0 0 " + width + " " + height,
        role: "img",
        "aria-label": "多縣市同政黨跨屆比較折線圖與盒狀圖"
      });

      var stepY = yMax >= 80 ? 20 : 10;
      for (var tick = 0; tick <= yMax; tick += stepY) {
        var ty = yFn(tick);
        svg.appendChild(svgEl("line", { x1: pad.left, x2: width - pad.right, y1: ty, y2: ty, class: "charts-grid-line" }));
        svg.appendChild(svgEl("text", { x: pad.left - 8, y: ty + 4, "text-anchor": "end", class: "charts-axis-label" }, tick + "%"));
      }

      var colW = plotW / YEARS.length;
      YEARS.forEach(function (yr, yIdx) {
        var cx = pad.left + colW * (yIdx + 0.5);
        svg.appendChild(svgEl("line", { x1: cx, x2: cx, y1: pad.top, y2: pad.top + plotH, class: "charts-year-guide" }));
        svg.appendChild(svgEl("text", { x: cx, y: height - 14, "text-anchor": "middle", class: "charts-axis-year" + (yr === "2026" ? " is-2026" : "") }, yr + " 年"));
      });

      var nCounties = targetCounties.length;
      var spread = Math.min(colW * 0.72, nCounties * 18);
      var boxW = Math.max(6, Math.min(14, (spread / Math.max(1, nCounties)) * 0.65));

      function offsetFor(idx) {
        if (nCounties <= 1) return 0;
        return ((idx - (nCounties - 1) / 2) / Math.max(1, nCounties - 1)) * spread * 0.7;
      }

      targetCounties.forEach(function (c, cIdx) {
        var color = OVERLAY_PALETTE[cIdx % OVERLAY_PALETTE.length];
        var dx = offsetFor(cIdx);
        var pts = [];

        YEARS.forEach(function (yr, yIdx) {
          if (!hasNominatedSeries(c, yr, seriesKey)) return;
          var box = getBox(c, yr, metric, seriesKey);
          if (!box) return;
          var cx = pad.left + colW * (yIdx + 0.5) + dx;

          if (state.layers.box) {
            svg.appendChild(svgEl("line", { x1: cx, x2: cx, y1: yFn(box.whi), y2: yFn(box.wlo), stroke: color, "stroke-width": 1.3, opacity: 0.75 }));
            svg.appendChild(svgEl("rect", {
              x: cx - boxW / 2,
              y: Math.min(yFn(box.q3), yFn(box.q1)),
              width: boxW,
              height: Math.max(2, Math.abs(yFn(box.q1) - yFn(box.q3))),
              rx: 2,
              fill: color,
              "fill-opacity": 0.18,
              stroke: color,
              "stroke-width": 1.3
            }));
            svg.appendChild(svgEl("line", { x1: cx - boxW / 2, x2: cx + boxW / 2, y1: yFn(box.med), y2: yFn(box.med), stroke: color, "stroke-width": 2.0 }));
          }

          pts.push({ yr: yr, box: box, x: cx, y: yFn(box.overall) });
        });

        if (state.layers.line && pts.length) {
          if (pts.length >= 2) {
            var d = pts.map(function (p, i) { return (i === 0 ? "M" : "L") + p.x.toFixed(1) + " " + p.y.toFixed(1); }).join(" ");
            svg.appendChild(svgEl("path", { d: d, fill: "none", stroke: color, "stroke-width": 2.4, "stroke-linecap": "round" }));
          }
          pts.forEach(function (p) {
            var dot = svgEl("circle", { cx: p.x, cy: p.y, r: 4.5, fill: color, stroke: "#0f172a", "stroke-width": 1.4, class: "charts-line-node" });
            dot.addEventListener("mousemove", function (ev) {
              showTooltip(ev.clientX, ev.clientY, makeTooltipHtml(c, p.yr, metric, seriesKey, p.box, null));
            });
            dot.addEventListener("mouseleave", hideTooltip);
            dot.addEventListener("click", function () {
              state.detailCounty = c.name;
              state.detailYear = p.yr;
              renderDetailStrip();
            });
            svg.appendChild(dot);
          });
        }
      });

      return svg;
    }

    var detailStripEl = null;

    function renderDetailStrip() {
      if (!detailStripEl) return;
      clearEl(detailStripEl);
      var county = countyByName[state.detailCounty] || counties[0];
      if (!county) return;
      var yr = state.detailYear;
      var yrData = county.y[yr];
      if (!yrData) return;

      var top = document.createElement("div");
      top.className = "charts-detail-top";

      var title = document.createElement("div");
      title.className = "charts-detail-title";
      var strong = document.createElement("strong");
      strong.textContent = county.name + " · " + yr + " 年村里分佈與全縣聚合明細";
      var badge = document.createElement("span");
      badge.className = "charts-badge";
      badge.textContent = METRIC_LABELS[state.metric];
      title.appendChild(strong);
      title.appendChild(badge);

      var actions = document.createElement("div");
      actions.className = "charts-detail-actions";
      YEARS.forEach(function (y) {
        var yBtn = document.createElement("button");
        yBtn.type = "button";
        yBtn.className = "charts-mini-btn" + (yr === y ? " active" : "");
        yBtn.textContent = y;
        yBtn.addEventListener("click", function () {
          state.detailYear = y;
          renderDetailStrip();
        });
        actions.appendChild(yBtn);
      });

      var mapBtn = document.createElement("button");
      mapBtn.type = "button";
      mapBtn.className = "charts-map-jump-btn";
      mapBtn.textContent = "🗺️ 在地圖檢視" + county.short;
      mapBtn.addEventListener("click", function () {
        jumpToMapCounty(county.name);
      });
      actions.appendChild(mapBtn);

      top.appendChild(title);
      top.appendChild(actions);
      detailStripEl.appendChild(top);

      var cards = document.createElement("div");
      cards.className = "charts-detail-grid";
      ["kmt", "dpp", "oth", "t"].forEach(function (sk) {
        var box = getBox(county, yr, state.metric, sk);
        if (!box) return;
        var card = document.createElement("div");
        card.className = "charts-stat-card";

        var head = document.createElement("div");
        head.className = "charts-stat-head";
        var dot = document.createElement("span");
        dot.className = "charts-swatch";
        dot.style.backgroundColor = SERIES_META[sk].stroke;
        var nm = document.createElement("strong");
        nm.textContent = SERIES_META[sk].shortLabel;
        var cand = document.createElement("span");
        cand.className = "charts-stat-cand";
        cand.textContent = sk === "t" ? "全縣總投票" : ((yrData.cand && yrData.cand[sk]) || "—");
        head.appendChild(dot);
        head.appendChild(nm);
        head.appendChild(cand);
        card.appendChild(head);

        var rows = document.createElement("div");
        rows.className = "charts-stat-rows";
        [
          ["全縣聚合（折線節點）", fmtPct(box.overall)],
          ["村里中位數（盒中線）", fmtPct(box.med)],
          ["村里算術平均", fmtPct(box.mean)],
          ["四分位距 Q1–Q3", fmtPct(box.q1) + " – " + fmtPct(box.q3)],
          ["標準差（村里數）", box.sd.toFixed(2) + "（" + box.n + " 里）"],
          ["最高村里", box.max_v + " · " + fmtPct(box.max)],
          ["最低村里", box.min_v + " · " + fmtPct(box.min)]
        ].forEach(function (pair) {
          var r = document.createElement("div");
          r.className = "charts-stat-row";
          var k = document.createElement("span");
          k.textContent = pair[0];
          var v = document.createElement("strong");
          v.textContent = pair[1];
          r.appendChild(k);
          r.appendChild(v);
          rows.appendChild(r);
        });
        card.appendChild(rows);
        cards.appendChild(card);
      });
      detailStripEl.appendChild(cards);

      if (yr === "2026" && Array.isArray(county.candidates_2026) && county.candidates_2026.length) {
        var cWrap = document.createElement("div");
        cWrap.className = "charts-2026-cands";
        var cTitle = document.createElement("div");
        cTitle.className = "charts-2026-cands-title";
        cTitle.textContent = county.name + " 2026 候選人完整開票（當選者：" + (county.summary_2026 && county.summary_2026.winner_name ? county.summary_2026.winner_name : "—") + " · 投票率 " + fmtPct(county.summary_2026 && county.summary_2026.turnout_pct) + "）：";
        cWrap.appendChild(cTitle);

        var chipList = document.createElement("div");
        chipList.className = "charts-cand-chip-row";
        county.candidates_2026.forEach(function (c26) {
          var chip = document.createElement("div");
          chip.className = "charts-cand-chip" + (c26.elected ? " is-elected" : "");
          var dot = document.createElement("span");
          dot.className = "charts-swatch";
          dot.style.backgroundColor = partyColor(c26.camp);
          var txt = document.createElement("span");
          txt.textContent = (c26.elected ? "★ " : "") + c26.no + "號 " + c26.name + "（" + c26.party + "）" + fmtInt(c26.votes) + " 票 · 催票率 " + fmtPct(c26.mobilization_pct) + " · 得票率 " + fmtPct(c26.vote_share_pct);
          chip.appendChild(dot);
          chip.appendChild(txt);
          chipList.appendChild(chip);
        });
        cWrap.appendChild(chipList);
        detailStripEl.appendChild(cWrap);
      }
    }

    function renderBoxplotView(parent) {
      var controls = document.createElement("div");
      controls.className = "charts-controls-panel";

      // Row 1: mode + metric
      var row1 = document.createElement("div");
      row1.className = "charts-control-row";

      var modeGroup = document.createElement("div");
      modeGroup.className = "charts-control-group";
      var modeLbl = document.createElement("span");
      modeLbl.className = "charts-control-label";
      modeLbl.textContent = "檢視範圍";
      modeGroup.appendChild(modeLbl);
      [
        { id: "single", label: "單一縣市" },
        { id: "six", label: "直轄六都" },
        { id: "multi", label: "多縣市自選" }
      ].forEach(function (m) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "charts-pill-btn" + (state.mode === m.id ? " active" : "");
        b.textContent = m.label;
        b.addEventListener("click", function () {
          state.mode = m.id;
          if (m.id === "single") state.detailCounty = state.singleCounty;
          if (m.id === "six" && sixNames.indexOf(state.detailCounty) < 0) state.detailCounty = sixNames[0];
          render();
        });
        modeGroup.appendChild(b);
      });
      row1.appendChild(modeGroup);

      if (state.mode !== "single") {
        var layoutGroup = document.createElement("div");
        layoutGroup.className = "charts-control-group";
        var layLbl = document.createElement("span");
        layLbl.className = "charts-control-label";
        layLbl.textContent = "圖表排列";
        layoutGroup.appendChild(layLbl);
        [
          { id: "grid", label: "獨立小倍圖" },
          { id: "overlay", label: "同政黨疊加" }
        ].forEach(function (ly) {
          var b = document.createElement("button");
          b.type = "button";
          b.className = "charts-pill-btn" + (state.layout === ly.id ? " active" : "");
          b.textContent = ly.label;
          b.addEventListener("click", function () {
            state.layout = ly.id;
            render();
          });
          layoutGroup.appendChild(b);
        });
        row1.appendChild(layoutGroup);
      }

      var metricGroup = document.createElement("div");
      metricGroup.className = "charts-control-group";
      var metLbl = document.createElement("span");
      metLbl.className = "charts-control-label";
      metLbl.textContent = "指標口徑";
      metricGroup.appendChild(metLbl);
      [
        { id: "mob", label: "催票率（含無效票）" },
        { id: "eff", label: "有效票催票率" },
        { id: "share", label: "得票率（有效票）" }
      ].forEach(function (mt) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "charts-pill-btn" + (state.metric === mt.id ? " active" : "");
        b.textContent = mt.label;
        b.addEventListener("click", function () {
          state.metric = mt.id;
          render();
        });
        metricGroup.appendChild(b);
      });
      row1.appendChild(metricGroup);
      controls.appendChild(row1);

      // Row 2: Series & Layers
      var row2 = document.createElement("div");
      row2.className = "charts-control-row";

      var layerGroup = document.createElement("div");
      layerGroup.className = "charts-control-group";
      var lLbl = document.createElement("span");
      lLbl.className = "charts-control-label";
      lLbl.textContent = "疊加圖層";
      layerGroup.appendChild(lLbl);
      [
        { key: "box", label: "村里盒狀圖" },
        { key: "line", label: "全縣聚合折線" },
        { key: "outliers", label: "離群村里" }
      ].forEach(function (ly) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "charts-toggle-btn" + (state.layers[ly.key] ? " active" : "");
        b.textContent = (state.layers[ly.key] ? "✓ " : "") + ly.label;
        b.addEventListener("click", function () {
          state.layers[ly.key] = !state.layers[ly.key];
          render();
        });
        layerGroup.appendChild(b);
      });
      row2.appendChild(layerGroup);

      var seriesGroup = document.createElement("div");
      seriesGroup.className = "charts-control-group";
      var sLbl = document.createElement("span");
      sLbl.className = "charts-control-label";
      sLbl.textContent = (state.mode !== "single" && state.layout === "overlay") ? "比較對象" : "顯示政黨／指標";
      seriesGroup.appendChild(sLbl);

      ["kmt", "dpp", "oth", "t"].forEach(function (sk) {
        var isOverlay = state.mode !== "single" && state.layout === "overlay";
        var active = isOverlay ? state.overlaySeries === sk : state.series[sk];
        var b = document.createElement("button");
        b.type = "button";
        b.className = "charts-series-btn" + (active ? " active" : "");
        var dot = document.createElement("span");
        dot.className = "charts-swatch";
        dot.style.backgroundColor = SERIES_META[sk].stroke;
        b.appendChild(dot);
        b.appendChild(document.createTextNode(SERIES_META[sk].shortLabel));
        b.addEventListener("click", function () {
          if (isOverlay) {
            state.overlaySeries = sk;
          } else {
            state.series[sk] = !state.series[sk];
            if (!["kmt", "dpp", "oth", "t"].some(function (k) { return state.series[k]; })) {
              state.series[sk] = true;
            }
          }
          render();
        });
        seriesGroup.appendChild(b);
      });
      row2.appendChild(seriesGroup);
      controls.appendChild(row2);

      // Row 3: County selector for single or multi
      if (state.mode === "single") {
        var singleBar = document.createElement("div");
        singleBar.className = "charts-county-picker";
        counties.forEach(function (c) {
          var b = document.createElement("button");
          b.type = "button";
          b.className = "charts-county-chip" + (state.singleCounty === c.name ? " active" : "") + (c.group === "six" ? " is-six" : "");
          b.textContent = c.short;
          b.addEventListener("click", function () {
            state.singleCounty = c.name;
            state.detailCounty = c.name;
            render();
          });
          singleBar.appendChild(b);
        });
        controls.appendChild(singleBar);
      } else if (state.mode === "multi") {
        var multiWrap = document.createElement("div");
        multiWrap.className = "charts-multi-wrap";

        var presetRow = document.createElement("div");
        presetRow.className = "charts-preset-row";
        Object.keys(PRESETS).forEach(function (pk) {
          var pBtn = document.createElement("button");
          pBtn.type = "button";
          pBtn.className = "charts-mini-btn";
          pBtn.textContent = PRESETS[pk].label;
          pBtn.addEventListener("click", function () {
            state.selectedMulti = PRESETS[pk].names.slice();
            if (state.selectedMulti.length) state.detailCounty = state.selectedMulti[0];
            render();
          });
          presetRow.appendChild(pBtn);
        });
        var sixPreset = document.createElement("button");
        sixPreset.type = "button";
        sixPreset.className = "charts-mini-btn";
        sixPreset.textContent = "直轄六都";
        sixPreset.addEventListener("click", function () {
          state.selectedMulti = sixNames.slice();
          state.detailCounty = sixNames[0];
          render();
        });
        presetRow.appendChild(sixPreset);

        var clearBtn = document.createElement("button");
        clearBtn.type = "button";
        clearBtn.className = "charts-mini-btn";
        clearBtn.textContent = "清空";
        clearBtn.addEventListener("click", function () {
          state.selectedMulti = [];
          render();
        });
        presetRow.appendChild(clearBtn);
        multiWrap.appendChild(presetRow);

        var chipGrid = document.createElement("div");
        chipGrid.className = "charts-county-picker";
        counties.forEach(function (c) {
          var checked = state.selectedMulti.indexOf(c.name) >= 0;
          var b = document.createElement("button");
          b.type = "button";
          b.className = "charts-county-chip" + (checked ? " active" : "") + (c.group === "six" ? " is-six" : "");
          b.textContent = c.short;
          b.addEventListener("click", function () {
            var idx = state.selectedMulti.indexOf(c.name);
            if (idx >= 0) {
              state.selectedMulti.splice(idx, 1);
            } else {
              state.selectedMulti.push(c.name);
              state.detailCounty = c.name;
            }
            render();
          });
          chipGrid.appendChild(b);
        });
        multiWrap.appendChild(chipGrid);
        controls.appendChild(multiWrap);
      }

      parent.appendChild(controls);

      var targetCounties = getActiveBoxCounties();
      if (!targetCounties.length) {
        var empty = document.createElement("div");
        empty.className = "charts-empty-state";
        empty.textContent = "請至少勾選一個縣市，即可檢視 2014–2026 村里盒狀圖與全縣聚合折線。";
        parent.appendChild(empty);
        return;
      }

      if (state.mode !== "single" && state.layout === "overlay") {
        var overlayCard = document.createElement("div");
        overlayCard.className = "charts-overlay-card";

        var oHead = document.createElement("div");
        oHead.className = "charts-card-head";
        var oTitle = document.createElement("h3");
        oTitle.textContent = SERIES_META[state.overlaySeries].label + " · " + METRIC_LABELS[state.metric] + "（跨縣市同屆對比）";
        var oHint = document.createElement("span");
        oHint.className = "charts-card-meta";
        oHint.textContent = "各縣市各自沿 2014→2018→2022→2026 時間軸連線（不跨縣市連線）";
        oHead.appendChild(oTitle);
        oHead.appendChild(oHint);
        overlayCard.appendChild(oHead);

        var legendRow = document.createElement("div");
        legendRow.className = "charts-overlay-legend";
        targetCounties.forEach(function (c, idx) {
          var item = document.createElement("button");
          item.type = "button";
          item.className = "charts-legend-item" + (state.detailCounty === c.name ? " active" : "");
          var dot = document.createElement("span");
          dot.className = "charts-swatch";
          dot.style.backgroundColor = OVERLAY_PALETTE[idx % OVERLAY_PALETTE.length];
          item.appendChild(dot);
          item.appendChild(document.createTextNode(c.name));
          item.addEventListener("click", function () {
            state.detailCounty = c.name;
            renderDetailStrip();
          });
          legendRow.appendChild(item);
        });
        overlayCard.appendChild(legendRow);
        overlayCard.appendChild(createOverlaySvg(targetCounties, state.metric, state.overlaySeries));
        parent.appendChild(overlayCard);
      } else {
        var activeSeries = getActiveSeriesList();
        var grid = document.createElement("div");
        grid.className = state.mode === "single" ? "charts-single-stage" : "charts-card-grid";

        targetCounties.forEach(function (c) {
          var card = document.createElement("article");
          card.className = "charts-county-card" + (state.detailCounty === c.name ? " is-selected" : "");

          var head = document.createElement("div");
          head.className = "charts-card-head";

          var left = document.createElement("div");
          left.className = "charts-card-title-wrap";
          var h3 = document.createElement("h3");
          h3.textContent = c.name;
          var meta = document.createElement("span");
          meta.className = "charts-card-meta";
          var s26 = c.summary_2026 || {};
          meta.textContent = "2026 當選：" + (s26.winner_name || "—") + " · 投票率 " + fmtPct(s26.turnout_pct);
          left.appendChild(h3);
          left.appendChild(meta);

          var right = document.createElement("div");
          right.className = "charts-card-actions";
          var mapBtn = document.createElement("button");
          mapBtn.type = "button";
          mapBtn.className = "charts-mini-btn";
          mapBtn.textContent = "🗺️ 地圖";
          mapBtn.addEventListener("click", function (ev) {
            ev.stopPropagation();
            jumpToMapCounty(c.name);
          });
          right.appendChild(mapBtn);

          head.appendChild(left);
          head.appendChild(right);
          card.appendChild(head);
          card.appendChild(createBoxplotSvg(c, state.metric, activeSeries, state.mode === "single"));

          card.addEventListener("click", function () {
            state.detailCounty = c.name;
            renderDetailStrip();
          });
          grid.appendChild(card);
        });
        parent.appendChild(grid);
      }

      detailStripEl = document.createElement("section");
      detailStripEl.className = "charts-detail-strip";
      parent.appendChild(detailStripEl);
      renderDetailStrip();
    }

    function createSlopeCardSvg(county, metric, activeSeries) {
      var width = 340;
      var height = 210;
      var pad = { top: 20, right: 44, bottom: 28, left: 44 };
      var x22 = pad.left + 32;
      var x26 = width - pad.right - 32;

      var yMax = 55;
      ["2022", "2026"].forEach(function (yr) {
        activeSeries.forEach(function (sk) {
          var b = getBox(county, yr, metric, sk);
          if (b && b.overall > yMax) yMax = b.overall;
        });
      });
      yMax = Math.min(100, Math.ceil((yMax + 6) / 10) * 10);
      var yFn = function (v) {
        var clamped = Math.max(0, Math.min(yMax, Number(v || 0)));
        return pad.top + (height - pad.top - pad.bottom) * (1 - clamped / yMax);
      };

      var svg = svgEl("svg", {
        class: "charts-svg",
        viewBox: "0 0 " + width + " " + height,
        role: "img",
        "aria-label": county.name + " 2022 至 2026 年變化斜率圖"
      });

      for (var t = 0; t <= yMax; t += 20) {
        var ty = yFn(t);
        svg.appendChild(svgEl("line", { x1: pad.left, x2: width - pad.right, y1: ty, y2: ty, class: "charts-grid-line" }));
        svg.appendChild(svgEl("text", { x: pad.left - 6, y: ty + 4, "text-anchor": "end", class: "charts-axis-label" }, t + "%"));
      }
      [
        { x: x22, lbl: "2022" },
        { x: x26, lbl: "2026" }
      ].forEach(function (col) {
        svg.appendChild(svgEl("line", { x1: col.x, x2: col.x, y1: pad.top, y2: height - pad.bottom, class: "charts-year-guide" }));
        svg.appendChild(svgEl("text", { x: col.x, y: height - 8, "text-anchor": "middle", class: "charts-axis-year" + (col.lbl === "2026" ? " is-2026" : "") }, col.lbl));
      });

      activeSeries.forEach(function (sk) {
        var b22 = hasNominatedSeries(county, "2022", sk) ? getBox(county, "2022", metric, sk) : null;
        var b26 = hasNominatedSeries(county, "2026", sk) ? getBox(county, "2026", metric, sk) : null;
        if (!b22 && !b26) return;
        var meta = SERIES_META[sk];

        if (b22 && b26) {
          svg.appendChild(svgEl("line", {
            x1: x22, y1: yFn(b22.overall),
            x2: x26, y2: yFn(b26.overall),
            stroke: meta.stroke,
            "stroke-width": 2.4,
            "stroke-dasharray": sk === "t" ? "5 3" : null
          }));
        }
        if (b22) {
          var d22 = svgEl("circle", { cx: x22, cy: yFn(b22.overall), r: 4.2, fill: meta.stroke, stroke: "#0f172a", "stroke-width": 1.3 });
          d22.addEventListener("mousemove", function (ev) {
            showTooltip(ev.clientX, ev.clientY, makeTooltipHtml(county, "2022", metric, sk, b22, null));
          });
          d22.addEventListener("mouseleave", hideTooltip);
          svg.appendChild(d22);
          svg.appendChild(svgEl("text", { x: x22 - 8, y: yFn(b22.overall) + 3, "text-anchor": "end", fill: meta.stroke, class: "charts-point-val" }, b22.overall.toFixed(1)));
        }
        if (b26) {
          var d26 = svgEl("circle", { cx: x26, cy: yFn(b26.overall), r: 4.6, fill: meta.stroke, stroke: "#0f172a", "stroke-width": 1.3 });
          d26.addEventListener("mousemove", function (ev) {
            showTooltip(ev.clientX, ev.clientY, makeTooltipHtml(county, "2026", metric, sk, b26, null));
          });
          d26.addEventListener("mouseleave", hideTooltip);
          svg.appendChild(d26);
          svg.appendChild(svgEl("text", { x: x26 + 8, y: yFn(b26.overall) + 3, "text-anchor": "start", fill: meta.stroke, class: "charts-point-val" }, b26.overall.toFixed(1)));
        }
      });

      return svg;
    }

    function deltaVal(county, metric, seriesKey) {
      var b22 = getBox(county, "2022", metric, seriesKey);
      var b26 = getBox(county, "2026", metric, seriesKey);
      if (!b22 || !b26) return 0;
      return b26.overall - b22.overall;
    }

    function renderDeltaView(parent) {
      var controls = document.createElement("div");
      controls.className = "charts-controls-panel";

      var row1 = document.createElement("div");
      row1.className = "charts-control-row";

      var regGrp = document.createElement("div");
      regGrp.className = "charts-control-group";
      var regLbl = document.createElement("span");
      regLbl.className = "charts-control-label";
      regLbl.textContent = "縣市分組";
      regGrp.appendChild(regLbl);
      [
        { id: "all", label: "全部 22 縣市（六都優先）" },
        { id: "six", label: "直轄六都" },
        { id: "other", label: "其餘 16 縣市" }
      ].forEach(function (rg) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "charts-pill-btn" + (state.deltaRegion === rg.id ? " active" : "");
        b.textContent = rg.label;
        b.addEventListener("click", function () {
          state.deltaRegion = rg.id;
          render();
        });
        regGrp.appendChild(b);
      });
      row1.appendChild(regGrp);

      var metGrp = document.createElement("div");
      metGrp.className = "charts-control-group";
      var metLbl = document.createElement("span");
      metLbl.className = "charts-control-label";
      metLbl.textContent = "指標口徑";
      metGrp.appendChild(metLbl);
      [
        { id: "mob", label: "催票率" },
        { id: "eff", label: "有效票催票率" },
        { id: "share", label: "得票率" }
      ].forEach(function (mt) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "charts-pill-btn" + (state.deltaMetric === mt.id ? " active" : "");
        b.textContent = mt.label;
        b.addEventListener("click", function () {
          state.deltaMetric = mt.id;
          render();
        });
        metGrp.appendChild(b);
      });
      row1.appendChild(metGrp);

      var sortGrp = document.createElement("div");
      sortGrp.className = "charts-control-group";
      var sortLbl = document.createElement("span");
      sortLbl.className = "charts-control-label";
      sortLbl.textContent = "排序";
      sortGrp.appendChild(sortLbl);
      var sortSel = document.createElement("select");
      sortSel.className = "charts-select";
      sortSel.setAttribute("aria-label", "2022 至 2026 變化排序方式");
      [
        { id: "default", label: "預設（六都優先）" },
        { id: "kmt_desc", label: "國民黨 Δ（高→低）" },
        { id: "dpp_desc", label: "民進黨 Δ（高→低）" },
        { id: "t_desc", label: "投票率 Δ（高→低）" }
      ].forEach(function (so) {
        var opt = document.createElement("option");
        opt.value = so.id;
        opt.textContent = so.label;
        opt.selected = state.deltaSort === so.id;
        sortSel.appendChild(opt);
      });
      sortSel.addEventListener("change", function () {
        state.deltaSort = sortSel.value;
        render();
      });
      sortGrp.appendChild(sortSel);
      row1.appendChild(sortGrp);

      controls.appendChild(row1);

      var row2 = document.createElement("div");
      row2.className = "charts-control-row";
      var serGrp = document.createElement("div");
      serGrp.className = "charts-control-group";
      var serLbl = document.createElement("span");
      serLbl.className = "charts-control-label";
      serLbl.textContent = "顯示線條";
      serGrp.appendChild(serLbl);
      ["kmt", "dpp", "oth", "t"].forEach(function (sk) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "charts-series-btn" + (state.deltaSeries[sk] ? " active" : "");
        var dot = document.createElement("span");
        dot.className = "charts-swatch";
        dot.style.backgroundColor = SERIES_META[sk].stroke;
        b.appendChild(dot);
        b.appendChild(document.createTextNode(SERIES_META[sk].shortLabel));
        b.addEventListener("click", function () {
          state.deltaSeries[sk] = !state.deltaSeries[sk];
          if (!["kmt", "dpp", "oth", "t"].some(function (k) { return state.deltaSeries[k]; })) {
            state.deltaSeries[sk] = true;
          }
          render();
        });
        serGrp.appendChild(b);
      });
      row2.appendChild(serGrp);
      controls.appendChild(row2);
      parent.appendChild(controls);

      var list = counties.filter(function (c) {
        if (state.deltaRegion === "six") return c.group === "six";
        if (state.deltaRegion === "other") return c.group !== "six";
        return true;
      });
      if (state.deltaSort === "kmt_desc") {
        list.sort(function (a, b) { return deltaVal(b, state.deltaMetric, "kmt") - deltaVal(a, state.deltaMetric, "kmt"); });
      } else if (state.deltaSort === "dpp_desc") {
        list.sort(function (a, b) { return deltaVal(b, state.deltaMetric, "dpp") - deltaVal(a, state.deltaMetric, "dpp"); });
      } else if (state.deltaSort === "t_desc") {
        list.sort(function (a, b) { return deltaVal(b, state.deltaMetric, "t") - deltaVal(a, state.deltaMetric, "t"); });
      }

      var activeDeltaSeries = ["kmt", "dpp", "oth", "t"].filter(function (sk) { return state.deltaSeries[sk]; });
      var grid = document.createElement("div");
      grid.className = "charts-slope-grid";
      list.forEach(function (c) {
        var card = document.createElement("article");
        card.className = "charts-slope-card";
        var head = document.createElement("div");
        head.className = "charts-card-head";
        var h3 = document.createElement("h3");
        h3.textContent = c.name;
        var badges = document.createElement("div");
        badges.className = "charts-delta-badges";
        ["kmt", "dpp"].forEach(function (sk) {
          var d = deltaVal(c, state.deltaMetric, sk);
          var sp = document.createElement("span");
          sp.className = "charts-delta-pill";
          sp.textContent = (sk === "kmt" ? "藍 " : "綠 ") + fmtDelta(d);
          badges.appendChild(sp);
        });
        head.appendChild(h3);
        head.appendChild(badges);
        card.appendChild(head);
        card.appendChild(createSlopeCardSvg(c, state.deltaMetric, activeDeltaSeries));

        var foot = document.createElement("div");
        foot.className = "charts-slope-foot";
        var s26 = c.summary_2026 || {};
        var winText = document.createElement("span");
        winText.textContent = "2026 當選：" + (s26.winner_name || "—");
        var openBoxBtn = document.createElement("button");
        openBoxBtn.type = "button";
        openBoxBtn.className = "charts-mini-btn";
        openBoxBtn.textContent = "歷屆盒狀圖";
        openBoxBtn.addEventListener("click", function () {
          state.subTab = "boxplot";
          state.mode = "single";
          state.singleCounty = c.name;
          state.detailCounty = c.name;
          state.detailYear = "2026";
          render();
        });
        foot.appendChild(winText);
        foot.appendChild(openBoxBtn);
        card.appendChild(foot);
        grid.appendChild(card);
      });
      parent.appendChild(grid);

      // Summary comparison table
      var tableWrap = document.createElement("div");
      tableWrap.className = "charts-table-wrap";
      var table = document.createElement("table");
      table.className = "charts-table";
      var thead = document.createElement("thead");
      thead.innerHTML =
        "<tr>" +
        "<th>縣市</th><th>2022 投票率</th><th>2026 投票率</th><th>投票率 Δ</th>" +
        "<th>2022 藍</th><th>2026 藍</th><th>藍 Δ</th>" +
        "<th>2022 綠</th><th>2026 綠</th><th>綠 Δ</th>" +
        "<th>2026 當選人</th><th>操作</th>" +
        "</tr>";
      table.appendChild(thead);

      var tbody = document.createElement("tbody");
      list.forEach(function (c) {
        var t22 = getBox(c, "2022", state.deltaMetric, "t");
        var t26 = getBox(c, "2026", state.deltaMetric, "t");
        var k22 = getBox(c, "2022", state.deltaMetric, "kmt");
        var k26 = getBox(c, "2026", state.deltaMetric, "kmt");
        var d22 = getBox(c, "2022", state.deltaMetric, "dpp");
        var d26 = getBox(c, "2026", state.deltaMetric, "dpp");
        var s26 = c.summary_2026 || {};

        var tr = document.createElement("tr");
        [
          c.name,
          fmtPct(t22 && t22.overall),
          fmtPct(t26 && t26.overall),
          fmtDelta(t22 && t26 ? t26.overall - t22.overall : null),
          fmtPct(k22 && k22.overall),
          fmtPct(k26 && k26.overall),
          fmtDelta(k22 && k26 ? k26.overall - k22.overall : null),
          fmtPct(d22 && d22.overall),
          fmtPct(d26 && d26.overall),
          fmtDelta(d22 && d26 ? d26.overall - d22.overall : null),
          s26.winner_name || "—"
        ].forEach(function (val) {
          var td = document.createElement("td");
          td.textContent = val;
          tr.appendChild(td);
        });

        var actTd = document.createElement("td");
        var jumpBtn = document.createElement("button");
        jumpBtn.type = "button";
        jumpBtn.className = "charts-mini-btn";
        jumpBtn.textContent = "地圖";
        jumpBtn.addEventListener("click", function () {
          jumpToMapCounty(c.name);
        });
        actTd.appendChild(jumpBtn);
        tr.appendChild(actTd);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      tableWrap.appendChild(table);
      parent.appendChild(tableWrap);
    }

    function renderCandidatesView(parent) {
      var controls = document.createElement("div");
      controls.className = "charts-controls-panel";
      var row = document.createElement("div");
      row.className = "charts-control-row";

      var search = document.createElement("input");
      search.type = "search";
      search.className = "charts-search-input";
      search.placeholder = "搜尋縣市、候選人或政黨…";
      search.value = state.candSearch;
      search.setAttribute("aria-label", "搜尋 2026 候選人");
      search.addEventListener("input", function () {
        state.candSearch = search.value;
        renderCandTableBody();
      });
      row.appendChild(search);

      var regGrp = document.createElement("div");
      regGrp.className = "charts-control-group";
      [
        { id: "all", label: "全部（" + allCandidates2026.length + "）" },
        { id: "six", label: "六都" },
        { id: "other", label: "其餘 16 縣市" },
        { id: "elected", label: "僅看當選人（22）" }
      ].forEach(function (rg) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "charts-pill-btn" + (state.candRegion === rg.id ? " active" : "");
        b.textContent = rg.label;
        b.addEventListener("click", function () {
          state.candRegion = rg.id;
          render();
        });
        regGrp.appendChild(b);
      });
      row.appendChild(regGrp);

      var sortSel = document.createElement("select");
      sortSel.className = "charts-select";
      sortSel.setAttribute("aria-label", "候選人排序方式");
      [
        { id: "default", label: "排序：預設（六都優先）" },
        { id: "mob_desc", label: "排序：催票率（高→低）" },
        { id: "eff_desc", label: "排序：有效票催票率（高→低）" },
        { id: "share_desc", label: "排序：得票率（高→低）" },
        { id: "votes_desc", label: "排序：得票數（高→低）" }
      ].forEach(function (so) {
        var opt = document.createElement("option");
        opt.value = so.id;
        opt.textContent = so.label;
        opt.selected = state.candSort === so.id;
        sortSel.appendChild(opt);
      });
      sortSel.addEventListener("change", function () {
        state.candSort = sortSel.value;
        renderCandTableBody();
      });
      row.appendChild(sortSel);

      controls.appendChild(row);
      parent.appendChild(controls);

      var countNote = document.createElement("div");
      countNote.className = "charts-cand-count";
      parent.appendChild(countNote);

      var tableWrap = document.createElement("div");
      tableWrap.className = "charts-table-wrap";
      var table = document.createElement("table");
      table.className = "charts-table";
      var thead = document.createElement("thead");
      thead.innerHTML =
        "<tr>" +
        "<th>#</th><th>縣市</th><th>號次</th><th>候選人</th><th>政黨</th>" +
        "<th>得票數</th><th>得票率</th><th>投票率</th><th>催票率</th><th>有效票催票率</th><th>檢視</th>" +
        "</tr>";
      table.appendChild(thead);
      var tbody = document.createElement("tbody");
      table.appendChild(tbody);
      tableWrap.appendChild(table);
      parent.appendChild(tableWrap);

      function renderCandTableBody() {
        var q = state.candSearch.trim().toLowerCase();
        var filtered = allCandidates2026.filter(function (r) {
          if (state.candRegion === "six" && r.group !== "six") return false;
          if (state.candRegion === "other" && r.group === "six") return false;
          if (state.candRegion === "elected" && !r.elected) return false;
          if (q) {
            var hay = (r.countyName + " " + r.name + " " + r.party).toLowerCase();
            if (hay.indexOf(q) < 0) return false;
          }
          return true;
        });

        if (state.candSort === "mob_desc") {
          filtered.sort(function (a, b) { return b.mobilization_pct - a.mobilization_pct; });
        } else if (state.candSort === "eff_desc") {
          filtered.sort(function (a, b) { return b.effective_mobilization_pct - a.effective_mobilization_pct; });
        } else if (state.candSort === "share_desc") {
          filtered.sort(function (a, b) { return b.vote_share_pct - a.vote_share_pct; });
        } else if (state.candSort === "votes_desc") {
          filtered.sort(function (a, b) { return b.votes - a.votes; });
        }

        countNote.textContent = "顯示 " + filtered.length + " / " + allCandidates2026.length + " 位候選人";
        clearEl(tbody);

        filtered.forEach(function (r, idx) {
          var tr = document.createElement("tr");
          if (r.elected) tr.className = "is-elected-row";

          var tdIdx = document.createElement("td");
          tdIdx.textContent = String(idx + 1);
          tr.appendChild(tdIdx);

          var tdCounty = document.createElement("td");
          tdCounty.textContent = r.countyName;
          tr.appendChild(tdCounty);

          var tdNo = document.createElement("td");
          tdNo.textContent = String(r.no);
          tr.appendChild(tdNo);

          var tdName = document.createElement("td");
          tdName.textContent = r.name + (r.elected ? " " : "");
          if (r.elected) {
            var badge = document.createElement("span");
            badge.className = "charts-elected-badge";
            badge.textContent = "★ 當選";
            tdName.appendChild(badge);
          }
          tr.appendChild(tdName);

          var tdParty = document.createElement("td");
          var dot = document.createElement("span");
          dot.className = "charts-swatch";
          dot.style.backgroundColor = partyColor(r.camp);
          tdParty.appendChild(dot);
          tdParty.appendChild(document.createTextNode(r.party));
          tr.appendChild(tdParty);

          [
            fmtInt(r.votes),
            fmtPct(r.vote_share_pct),
            fmtPct(r.turnout_pct),
            fmtPct(r.mobilization_pct),
            fmtPct(r.effective_mobilization_pct)
          ].forEach(function (val) {
            var td = document.createElement("td");
            td.textContent = val;
            tr.appendChild(td);
          });

          var tdAct = document.createElement("td");
          var boxBtn = document.createElement("button");
          boxBtn.type = "button";
          boxBtn.className = "charts-mini-btn";
          boxBtn.textContent = "圖表";
          boxBtn.addEventListener("click", function () {
            state.subTab = "boxplot";
            state.mode = "single";
            state.singleCounty = r.countyName;
            state.detailCounty = r.countyName;
            state.detailYear = "2026";
            render();
          });
          var mapBtn = document.createElement("button");
          mapBtn.type = "button";
          mapBtn.className = "charts-mini-btn";
          mapBtn.textContent = "地圖";
          mapBtn.addEventListener("click", function () {
            jumpToMapCounty(r.countyName);
          });
          tdAct.appendChild(boxBtn);
          tdAct.appendChild(document.createTextNode(" "));
          tdAct.appendChild(mapBtn);
          tr.appendChild(tdAct);

          tbody.appendChild(tr);
        });
      }

      renderCandTableBody();
    }

    function render() {
      hideTooltip();
      clearEl(shell);
      shell.appendChild(buildHeader());
      var body = document.createElement("div");
      body.className = "charts-view-body";
      if (state.subTab === "boxplot") {
        renderBoxplotView(body);
      } else if (state.subTab === "delta") {
        renderDeltaView(body);
      } else {
        renderCandidatesView(body);
      }
      shell.appendChild(body);
      shell.appendChild(tooltip);
    }

    containerEl.appendChild(shell);
    render();
  }

  root.ElectionMobilizationCharts = {
    mount: mount
  };
})(typeof window !== "undefined" ? window : globalThis);
