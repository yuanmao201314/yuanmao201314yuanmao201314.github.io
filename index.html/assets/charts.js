// assets/charts.js — 温室温湿度监测平台核心逻辑
(function() {
  'use strict';

  // ===== CSS变量读取 =====
  var style = getComputedStyle(document.documentElement);
  var accent = style.getPropertyValue('--accent').trim();
  var accent2 = style.getPropertyValue('--accent2').trim();
  var accent3 = style.getPropertyValue('--accent3').trim();
  var accent4 = style.getPropertyValue('--accent4').trim();
  var ink = style.getPropertyValue('--ink').trim();
  var muted = style.getPropertyValue('--muted').trim();
  var rule = style.getPropertyValue('--rule').trim();
  var bg = style.getPropertyValue('--bg').trim();
  var bg2 = style.getPropertyValue('--bg2').trim();
  var bg3 = style.getPropertyValue('--bg3').trim();

  // ===== 数据存储 =====
  var greenhouses = [
    {
      id: 'gh1', name: '1号温室', desc: '番茄种植区',
      thresholds: { tempMin: 18, tempMax: 32, humMin: 40, humMax: 80 },
      current: { temp: 25.3, hum: 62 }
    },
    {
      id: 'gh2', name: '2号温室', desc: '黄瓜种植区',
      thresholds: { tempMin: 20, tempMax: 35, humMin: 50, humMax: 85 },
      current: { temp: 28.7, hum: 71 }
    },
    {
      id: 'gh3', name: '3号温室', desc: '花卉培育区',
      thresholds: { tempMin: 15, tempMax: 28, humMin: 45, humMax: 75 },
      current: { temp: 22.1, hum: 58 }
    }
  ];

  var currentGH = greenhouses[0];
  var alerts = [];
  var chartTrend = null;
  var chartGauge = null;
  var chartHistory = null;
  var currentRange = '1h';
  var historyRange = '24h';

  // ===== 工具函数 =====
  function rand(min, max) { return Math.round((Math.random() * (max - min) + min) * 10) / 10; }

  function formatTime(date) {
    var h = String(date.getHours()).padStart(2, '0');
    var m = String(date.getMinutes()).padStart(2, '0');
    var s = String(date.getSeconds()).padStart(2, '0');
    return h + ':' + m + ':' + s;
  }

  function formatDateTime(date) {
    var mo = String(date.getMonth() + 1).padStart(2, '0');
    var d = String(date.getDate()).padStart(2, '0');
    return mo + '-' + d + ' ' + formatTime(date);
  }

  function generateHistoryData(gh, count, intervalMs) {
    var data = [];
    var now = Date.now();
    var baseTemp = gh.current.temp;
    var baseHum = gh.current.hum;
    for (var i = count - 1; i >= 0; i--) {
      var t = new Date(now - i * intervalMs);
      data.push({
        time: t,
        temp: rand(baseTemp - 5, baseTemp + 5),
        hum: rand(baseHum - 15, baseHum + 15)
      });
    }
    return data;
  }

  function checkStatus(value, min, max) {
    if (value < min || value > max) return 'danger';
    if (value < min + (max - min) * 0.1 || value > max - (max - min) * 0.1) return 'warning';
    return 'normal';
  }

  function statusText(s) {
    if (s === 'danger') return '异常';
    if (s === 'warning') return '预警';
    return '正常';
  }

  // ===== 时间显示 =====
  function updateClock() {
    document.getElementById('currentTime').textContent = formatTime(new Date());
  }
  setInterval(updateClock, 1000);
  updateClock();

  // ===== Toast通知 =====
  window.showToast = function(message, type) {
    type = type || 'success';
    var container = document.getElementById('toastContainer');
    var icons = { success: '\u2705', warning: '\u26A0\uFE0F', danger: '\u274C' };
    var toast = document.createElement('div');
    toast.className = 'toast ' + type;
    toast.innerHTML =
      '<span class="toast-icon">' + (icons[type] || '') + '</span>' +
      '<span class="toast-text">' + message + '</span>' +
      '<span class="toast-close" onclick="this.parentElement.remove()">\u2715</span>';
    container.appendChild(toast);
    setTimeout(function() { if (toast.parentElement) toast.remove(); }, 4000);
  };

  // ===== 页面切换 =====
  window.switchPage = function(page) {
    document.querySelectorAll('.page').forEach(function(p) { p.classList.remove('active'); });
    document.getElementById('page-' + page).classList.add('active');
    document.querySelectorAll('.nav-item').forEach(function(n) {
      n.classList.toggle('active', n.getAttribute('data-page') === page);
    });
    if (page === 'history') { renderHistoryChart(); renderHistoryTable(); }
    if (page === 'threshold') { renderThresholdPage(); }
    if (page === 'alerts') { renderAlertList(); }
  };

  // ===== 温室列表渲染 =====
  function renderGreenhouseList() {
    var list = document.getElementById('greenhouseList');
    list.innerHTML = '';
    greenhouses.forEach(function(gh) {
      var ts = checkStatus(gh.current.temp, gh.thresholds.tempMin, gh.thresholds.tempMax);
      var hs = checkStatus(gh.current.hum, gh.thresholds.humMin, gh.thresholds.humMax);
      var overall = ts === 'danger' || hs === 'danger' ? 'danger' : (ts === 'warning' || hs === 'warning' ? 'warning' : '');
      var div = document.createElement('div');
      div.className = 'gh-item' + (gh.id === currentGH.id ? ' active' : '');
      div.innerHTML =
        '<div class="gh-dot ' + overall + '"></div>' +
        '<span class="gh-name">' + gh.name + '</span>' +
        '<span class="gh-temp">' + gh.current.temp.toFixed(1) + '\u00B0C</span>';
      div.onclick = function() { selectGreenhouse(gh.id); };
      list.appendChild(div);
    });
  }

  // ===== 选择温室 =====
  function selectGreenhouse(id) {
    currentGH = greenhouses.find(function(g) { return g.id === id; }) || greenhouses[0];
    renderGreenhouseList();
    renderDashboard();
    renderTrendChart();
    renderGaugeChart();
  }

  // ===== 实时监控仪表板 =====
  function renderDashboard() {
    document.getElementById('currentGHName').textContent = currentGH.name;
    document.getElementById('currentGHDesc').textContent = currentGH.desc;

    var ts = checkStatus(currentGH.current.temp, currentGH.thresholds.tempMin, currentGH.thresholds.tempMax);
    var hs = checkStatus(currentGH.current.hum, currentGH.thresholds.humMin, currentGH.thresholds.humMax);
    var overall = ts === 'danger' || hs === 'danger' ? 'danger' : (ts === 'warning' || hs === 'warning' ? 'warning' : 'normal');
    var statusEl = document.getElementById('currentGHStatus');
    statusEl.className = 'gh-status ' + overall;
    statusEl.querySelector('span').textContent = statusText(overall);

    var tempChange = rand(-1.5, 1.5);
    var humChange = rand(-3, 3);

    var grid = document.getElementById('statsGrid');
    grid.innerHTML =
      '<div class="stat-card">' +
        '<div class="stat-icon" style="background:rgba(255,107,107,0.12);color:var(--danger);">\uD83C\uDF21\uFE0F</div>' +
        '<div class="stat-label">当前温度</div>' +
        '<div class="stat-value">' + currentGH.current.temp.toFixed(1) + '<span class="stat-unit">\u00B0C</span></div>' +
        '<div class="stat-change ' + (tempChange > 0 ? 'up' : 'down') + '">' +
          (tempChange > 0 ? '\u2191' : '\u2193') + ' ' + Math.abs(tempChange).toFixed(1) + '\u00B0C 较上次</div>' +
        '<div class="stat-bg-icon">\uD83C\uDF21\uFE0F</div>' +
      '</div>' +
      '<div class="stat-card">' +
        '<div class="stat-icon" style="background:rgba(108,156,255,0.12);color:var(--accent4);">\uD83D\uDCA7</div>' +
        '<div class="stat-label">当前湿度</div>' +
        '<div class="stat-value">' + currentGH.current.hum.toFixed(1) + '<span class="stat-unit">%RH</span></div>' +
        '<div class="stat-change ' + (humChange > 0 ? 'up' : 'down') + '">' +
          (humChange > 0 ? '\u2191' : '\u2193') + ' ' + Math.abs(humChange).toFixed(1) + '% 较上次</div>' +
        '<div class="stat-bg-icon">\uD83D\uDCA7</div>' +
      '</div>' +
      '<div class="stat-card">' +
        '<div class="stat-icon" style="background:rgba(0,212,170,0.12);color:var(--accent);">\uD83D\uDCC8</div>' +
        '<div class="stat-label">温度范围</div>' +
        '<div class="stat-value" style="font-size:1.2rem;">' + currentGH.thresholds.tempMin + ' ~ ' + currentGH.thresholds.tempMax + '<span class="stat-unit">\u00B0C</span></div>' +
        '<div class="stat-change normal">\u2705 阈值范围内</div>' +
        '<div class="stat-bg-icon">\u2697\uFE0F</div>' +
      '</div>' +
      '<div class="stat-card">' +
        '<div class="stat-icon" style="background:rgba(255,217,61,0.12);color:var(--warning);">\uD83D\uDD14</div>' +
        '<div class="stat-label">告警次数</div>' +
        '<div class="stat-value">' + alerts.filter(function(a) { return a.ghId === currentGH.id; }).length + '<span class="stat-unit">条</span></div>' +
        '<div class="stat-change normal">\uD83D\uDCC5 今日累计</div>' +
        '<div class="stat-bg-icon">\uD83D\uDD14</div>' +
      '</div>';
  }

  // ===== 趋势图 =====
  function renderTrendChart() {
    if (!chartTrend) {
      chartTrend = echarts.init(document.getElementById('chart-trend'), null, { renderer: 'svg' });
      window.addEventListener('resize', function() { chartTrend.resize(); });
    }
    var counts = { '1h': 60, '6h': 72, '24h': 96, '7d': 168 };
    var intervals = { '1h': 60000, '6h': 300000, '24h': 900000, '7d': 3600000 };
    var count = counts[currentRange] || 60;
    var interval = intervals[currentRange] || 60000;
    var data = generateHistoryData(currentGH, count, interval);
    var xData = data.map(function(d) { return formatTime(d.time); });
    var tempData = data.map(function(d) { return d.temp; });
    var humData = data.map(function(d) { return d.hum; });

    chartTrend.setOption({
      animation: false,
      tooltip: {
        trigger: 'axis',
        appendToBody: true,
        backgroundColor: bg2,
        borderColor: rule,
        textStyle: { color: ink, fontFamily: 'Outfit' },
        formatter: function(params) {
          var s = '<div style="font-weight:600;margin-bottom:4px;">' + params[0].axisValue + '</div>';
          params.forEach(function(p) {
            s += '<div style="display:flex;align-items:center;gap:6px;margin:2px 0;">' +
              '<span style="width:8px;height:8px;border-radius:50%;background:' + p.color + ';"></span>' +
              '<span>' + p.seriesName + ': <b>' + p.value + '</b></span></div>';
          });
          return s;
        }
      },
      legend: {
        data: ['温度', '湿度'],
        top: 0,
        right: 0,
        textStyle: { color: muted, fontFamily: 'Outfit', fontSize: 12 }
      },
      grid: { left: 50, right: 50, top: 40, bottom: 30 },
      xAxis: {
        type: 'category',
        data: xData,
        axisLine: { lineStyle: { color: rule } },
        axisLabel: { color: muted, fontSize: 10, fontFamily: 'JetBrainsMono', interval: 'auto' },
        splitLine: { show: false }
      },
      yAxis: [
        {
          type: 'value',
          name: '\u00B0C',
          nameTextStyle: { color: muted, fontSize: 11 },
          axisLine: { show: false },
          axisLabel: { color: muted, fontSize: 10, fontFamily: 'JetBrainsMono' },
          splitLine: { lineStyle: { color: rule, type: 'dashed' } }
        },
        {
          type: 'value',
          name: '%RH',
          nameTextStyle: { color: muted, fontSize: 11 },
          axisLine: { show: false },
          axisLabel: { color: muted, fontSize: 10, fontFamily: 'JetBrainsMono' },
          splitLine: { show: false }
        }
      ],
      series: [
        {
          name: '温度',
          type: 'line',
          data: tempData,
          smooth: true,
          symbol: 'none',
          lineStyle: { color: accent2, width: 2 },
          areaStyle: {
            color: {
              type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: accent2 + '30' },
                { offset: 1, color: accent2 + '05' }
              ]
            }
          },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: accent2 + '60', type: 'dashed', width: 1 },
            data: [
              { yAxis: currentGH.thresholds.tempMin, label: { formatter: '低温 {c}\u00B0C', color: muted, fontSize: 10, fontFamily: 'Outfit' } },
              { yAxis: currentGH.thresholds.tempMax, label: { formatter: '高温 {c}\u00B0C', color: muted, fontSize: 10, fontFamily: 'Outfit' } }
            ]
          }
        },
        {
          name: '湿度',
          type: 'line',
          yAxisIndex: 1,
          data: humData,
          smooth: true,
          symbol: 'none',
          lineStyle: { color: accent4, width: 2 },
          areaStyle: {
            color: {
              type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: accent4 + '30' },
                { offset: 1, color: accent4 + '05' }
              ]
            }
          },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: accent4 + '60', type: 'dashed', width: 1 },
            data: [
              { yAxis: currentGH.thresholds.humMin, label: { formatter: '低湿 {c}%', color: muted, fontSize: 10, fontFamily: 'Outfit' } },
              { yAxis: currentGH.thresholds.humMax, label: { formatter: '高湿 {c}%', color: muted, fontSize: 10, fontFamily: 'Outfit' } }
            ]
          }
        }
      ]
    });
  }

  window.setChartRange = function(el, range) {
    currentRange = range;
    el.parentElement.querySelectorAll('.chart-tab').forEach(function(t) { t.classList.remove('active'); });
    el.classList.add('active');
    renderTrendChart();
  };

  // ===== 仪表盘 =====
  function renderGaugeChart() {
    if (!chartGauge) {
      chartGauge = echarts.init(document.getElementById('chart-gauge'), null, { renderer: 'svg' });
      window.addEventListener('resize', function() { chartGauge.resize(); });
    }
    chartGauge.setOption({
      animation: false,
      series: [
        {
          type: 'gauge',
          center: ['30%', '55%'],
          radius: '70%',
          min: -10,
          max: 50,
          splitNumber: 6,
          axisLine: {
            lineStyle: {
              width: 12,
              color: [
                [0.3, accent4],
                [0.5, accent],
                [0.7, accent3],
                [1, accent2]
              ]
            }
          },
          pointer: { width: 4, length: '60%', itemStyle: { color: ink } },
          axisTick: { length: 6, lineStyle: { color: muted } },
          splitLine: { length: 12, lineStyle: { color: muted, width: 1 } },
          axisLabel: { color: muted, fontSize: 10, fontFamily: 'JetBrainsMono', distance: 14 },
          title: { offsetCenter: [0, '80%'], color: muted, fontSize: 12, fontFamily: 'Outfit' },
          detail: {
            offsetCenter: [0, '55%'],
            fontSize: 22,
            fontFamily: 'JetBrainsMono',
            fontWeight: 700,
            color: ink,
            formatter: '{value}\u00B0C'
          },
          data: [{ value: currentGH.current.temp, name: '温度' }]
        },
        {
          type: 'gauge',
          center: ['72%', '55%'],
          radius: '70%',
          min: 0,
          max: 100,
          splitNumber: 5,
          axisLine: {
            lineStyle: {
              width: 12,
              color: [
                [0.3, accent3],
                [0.5, accent],
                [0.8, accent4],
                [1, accent4]
              ]
            }
          },
          pointer: { width: 4, length: '60%', itemStyle: { color: ink } },
          axisTick: { length: 6, lineStyle: { color: muted } },
          splitLine: { length: 12, lineStyle: { color: muted, width: 1 } },
          axisLabel: { color: muted, fontSize: 10, fontFamily: 'JetBrainsMono', distance: 14 },
          title: { offsetCenter: [0, '80%'], color: muted, fontSize: 12, fontFamily: 'Outfit' },
          detail: {
            offsetCenter: [0, '55%'],
            fontSize: 22,
            fontFamily: 'JetBrainsMono',
            fontWeight: 700,
            color: ink,
            formatter: '{value}%RH'
          },
          data: [{ value: currentGH.current.hum, name: '湿度' }]
        }
      ]
    });
  }

  // ===== 历史数据图表 =====
  window.renderHistoryChart = function() {
    if (!chartHistory) {
      chartHistory = echarts.init(document.getElementById('chart-history'), null, { renderer: 'svg' });
      window.addEventListener('resize', function() { chartHistory.resize(); });
    }
    var counts = { '24h': 48, '7d': 84, '30d': 60 };
    var intervals = { '24h': 1800000, '7d': 7200000, '30d': 43200000 };
    var count = counts[historyRange] || 48;
    var interval = intervals[historyRange] || 1800000;
    var data = generateHistoryData(currentGH, count, interval);
    var xData = data.map(function(d) { return formatDateTime(d.time); });
    var tempData = data.map(function(d) { return d.temp; });
    var humData = data.map(function(d) { return d.hum; });

    chartHistory.setOption({
      animation: false,
      tooltip: {
        trigger: 'axis',
        appendToBody: true,
        backgroundColor: bg2,
        borderColor: rule,
        textStyle: { color: ink, fontFamily: 'Outfit' },
        formatter: function(params) {
          var s = '<div style="font-weight:600;margin-bottom:4px;">' + params[0].axisValue + '</div>';
          params.forEach(function(p) {
            s += '<div style="display:flex;align-items:center;gap:6px;margin:2px 0;">' +
              '<span style="width:8px;height:8px;border-radius:50%;background:' + p.color + ';"></span>' +
              '<span>' + p.seriesName + ': <b>' + p.value + '</b></span></div>';
          });
          return s;
        }
      },
      legend: {
        data: ['温度', '湿度'],
        top: 0,
        right: 0,
        textStyle: { color: muted, fontFamily: 'Outfit', fontSize: 12 }
      },
      grid: { left: 50, right: 50, top: 40, bottom: 30 },
      xAxis: {
        type: 'category',
        data: xData,
        axisLine: { lineStyle: { color: rule } },
        axisLabel: { color: muted, fontSize: 10, fontFamily: 'JetBrainsMono', interval: Math.floor(count / 8) },
        splitLine: { show: false }
      },
      yAxis: [
        {
          type: 'value',
          name: '\u00B0C',
          nameTextStyle: { color: muted, fontSize: 11 },
          axisLine: { show: false },
          axisLabel: { color: muted, fontSize: 10, fontFamily: 'JetBrainsMono' },
          splitLine: { lineStyle: { color: rule, type: 'dashed' } }
        },
        {
          type: 'value',
          name: '%RH',
          nameTextStyle: { color: muted, fontSize: 11 },
          axisLine: { show: false },
          axisLabel: { color: muted, fontSize: 10, fontFamily: 'JetBrainsMono' },
          splitLine: { show: false }
        }
      ],
      series: [
        {
          name: '温度',
          type: 'line',
          data: tempData,
          smooth: true,
          symbol: 'circle',
          symbolSize: 4,
          lineStyle: { color: accent2, width: 2 },
          itemStyle: { color: accent2 },
          areaStyle: {
            color: {
              type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: accent2 + '25' },
                { offset: 1, color: accent2 + '03' }
              ]
            }
          },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: accent2 + '50', type: 'dashed', width: 1 },
            data: [
              { yAxis: currentGH.thresholds.tempMin },
              { yAxis: currentGH.thresholds.tempMax }
            ]
          }
        },
        {
          name: '湿度',
          type: 'line',
          yAxisIndex: 1,
          data: humData,
          smooth: true,
          symbol: 'circle',
          symbolSize: 4,
          lineStyle: { color: accent4, width: 2 },
          itemStyle: { color: accent4 },
          areaStyle: {
            color: {
              type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: accent4 + '25' },
                { offset: 1, color: accent4 + '03' }
              ]
            }
          },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: accent4 + '50', type: 'dashed', width: 1 },
            data: [
              { yAxis: currentGH.thresholds.humMin },
              { yAxis: currentGH.thresholds.humMax }
            ]
          }
        }
      ]
    });
  };

  window.setHistoryRange = function(el, range) {
    historyRange = range;
    el.parentElement.querySelectorAll('.chart-tab').forEach(function(t) { t.classList.remove('active'); });
    el.classList.add('active');
    renderHistoryChart();
    renderHistoryTable();
  };

  // ===== 历史数据表格 =====
  window.renderHistoryTable = function() {
    var counts = { '24h': 20, '7d': 28, '30d': 30 };
    var intervals = { '24h': 1800000, '7d': 7200000, '30d': 43200000 };
    var count = counts[historyRange] || 20;
    var interval = intervals[historyRange] || 1800000;
    var data = generateHistoryData(currentGH, count, interval);
    var tbody = document.getElementById('historyTableBody');
    tbody.innerHTML = '';
    data.reverse().forEach(function(d) {
      var ts = checkStatus(d.temp, currentGH.thresholds.tempMin, currentGH.thresholds.tempMax);
      var hs = checkStatus(d.hum, currentGH.thresholds.humMin, currentGH.thresholds.humMax);
      var tr = document.createElement('tr');
      tr.innerHTML =
        '<td class="mono">' + formatDateTime(d.time) + '</td>' +
        '<td class="mono">' + d.temp.toFixed(1) + '</td>' +
        '<td class="mono">' + d.hum.toFixed(1) + '</td>' +
        '<td><span class="status-tag ' + ts + '">' + statusText(ts) + '</span></td>' +
        '<td><span class="status-tag ' + hs + '">' + statusText(hs) + '</span></td>';
      tbody.appendChild(tr);
    });
  };

  // ===== 阈值设置 =====
  window.renderThresholdPage = function() {
    var grid = document.getElementById('thresholdGrid');
    grid.innerHTML =
      '<div class="threshold-card">' +
        '<div class="threshold-card-title">\uD83C\uDF21\uFE0F 温度阈值设置</div>' +
        '<div class="threshold-row">' +
          '<span class="threshold-label">最低温度</span>' +
          '<div class="threshold-input-group">' +
            '<input type="number" class="threshold-input" id="thTempMin" value="' + currentGH.thresholds.tempMin + '">' +
            '<span class="threshold-unit">\u00B0C</span>' +
          '</div>' +
        '</div>' +
        '<div class="threshold-row">' +
          '<span class="threshold-label">最高温度</span>' +
          '<div class="threshold-input-group">' +
            '<input type="number" class="threshold-input" id="thTempMax" value="' + currentGH.thresholds.tempMax + '">' +
            '<span class="threshold-unit">\u00B0C</span>' +
          '</div>' +
        '</div>' +
        '<div class="threshold-range-bar"><div class="threshold-range-fill"></div></div>' +
        '<div class="threshold-range-labels"><span>' + currentGH.thresholds.tempMin + '\u00B0C</span><span>' + currentGH.thresholds.tempMax + '\u00B0C</span></div>' +
      '</div>' +
      '<div class="threshold-card">' +
        '<div class="threshold-card-title">\uD83D\uDCA7 湿度阈值设置</div>' +
        '<div class="threshold-row">' +
          '<span class="threshold-label">最低湿度</span>' +
          '<div class="threshold-input-group">' +
            '<input type="number" class="threshold-input" id="thHumMin" value="' + currentGH.thresholds.humMin + '">' +
            '<span class="threshold-unit">%RH</span>' +
          '</div>' +
        '</div>' +
        '<div class="threshold-row">' +
          '<span class="threshold-label">最高湿度</span>' +
          '<div class="threshold-input-group">' +
            '<input type="number" class="threshold-input" id="thHumMax" value="' + currentGH.thresholds.humMax + '">' +
            '<span class="threshold-unit">%RH</span>' +
          '</div>' +
        '</div>' +
        '<div class="threshold-range-bar"><div class="threshold-range-fill"></div></div>' +
        '<div class="threshold-range-labels"><span>' + currentGH.thresholds.humMin + '%RH</span><span>' + currentGH.thresholds.humMax + '%RH</span></div>' +
      '</div>';
  };

  window.saveThresholds = function() {
    var tMin = parseFloat(document.getElementById('thTempMin').value);
    var tMax = parseFloat(document.getElementById('thTempMax').value);
    var hMin = parseFloat(document.getElementById('thHumMin').value);
    var hMax = parseFloat(document.getElementById('thHumMax').value);
    if (isNaN(tMin) || isNaN(tMax) || isNaN(hMin) || isNaN(hMax)) {
      showToast('请输入有效的数值', 'warning');
      return;
    }
    if (tMin >= tMax) {
      showToast('最低温度必须小于最高温度', 'warning');
      return;
    }
    if (hMin >= hMax) {
      showToast('最低湿度必须小于最高湿度', 'warning');
      return;
    }
    currentGH.thresholds.tempMin = tMin;
    currentGH.thresholds.tempMax = tMax;
    currentGH.thresholds.humMin = hMin;
    currentGH.thresholds.humMax = hMax;
    showToast('阈值设置已保存 — ' + currentGH.name, 'success');
    renderDashboard();
    renderTrendChart();
    renderGaugeChart();
    renderThresholdPage();
  };

  // ===== 告警系统 =====
  function generateAlerts() {
    var types = [
      { type: 'danger', title: '温度超限告警', desc: '温度超出设定阈值范围' },
      { type: 'danger', title: '湿度超限告警', desc: '湿度超出设定阈值范围' },
      { type: 'warning', title: '温度接近阈值', desc: '温度接近设定阈值上限' },
      { type: 'warning', title: '湿度接近阈值', desc: '湿度接近设定阈值下限' },
      { type: 'info', title: '设备状态更新', desc: '传感器数据已同步' }
    ];
    alerts = [];
    var now = Date.now();
    for (var i = 0; i < 12; i++) {
      var t = types[Math.floor(Math.random() * types.length)];
      var gh = greenhouses[Math.floor(Math.random() * greenhouses.length)];
      alerts.push({
        id: 'alert-' + i,
        ghId: gh.id,
        ghName: gh.name,
        type: t.type,
        title: t.title,
        desc: '[' + gh.name + '] ' + t.desc,
        time: new Date(now - Math.random() * 86400000)
      });
    }
    alerts.sort(function(a, b) { return b.time - a.time; });
    updateAlertBadge();
  }

  function updateAlertBadge() {
    var count = alerts.filter(function(a) { return a.type === 'danger' || a.type === 'warning'; }).length;
    document.getElementById('alertCount').textContent = count;
    document.getElementById('alertCount').style.display = count > 0 ? 'flex' : 'none';
  }

  window.renderAlertList = function() {
    var list = document.getElementById('alertList');
    list.innerHTML = '';
    if (alerts.length === 0) {
      list.innerHTML = '<div style="text-align:center;padding:2rem;color:var(--muted);">暂无告警记录</div>';
      return;
    }
    var iconMap = { danger: '\uD83D\uDD34', warning: '\uD83D\uDFE1', info: '\uD83D\uDD35' };
    alerts.forEach(function(a) {
      var div = document.createElement('div');
      div.className = 'alert-item';
      div.innerHTML =
        '<div class="alert-icon ' + a.type + '">' + iconMap[a.type] + '</div>' +
        '<div class="alert-content">' +
          '<div class="alert-title">' + a.title + '</div>' +
          '<div class="alert-desc">' + a.desc + '</div>' +
        '</div>' +
        '<div class="alert-time">' + formatDateTime(a.time) + '</div>';
      list.appendChild(div);
    });
  };

  window.clearAlerts = function() {
    alerts = alerts.filter(function(a) { return a.type === 'danger'; });
    updateAlertBadge();
    renderAlertList();
    showToast('已清除非紧急告警', 'success');
  };

  // ===== 添加温室 =====
  window.openAddModal = function() {
    document.getElementById('addModal').classList.add('show');
    document.getElementById('ghNameInput').value = '';
    document.getElementById('ghDescInput').value = '';
    setTimeout(function() { document.getElementById('ghNameInput').focus(); }, 100);
  };

  window.closeAddModal = function() {
    document.getElementById('addModal').classList.remove('show');
  };

  window.addGreenhouse = function() {
    var name = document.getElementById('ghNameInput').value.trim();
    var desc = document.getElementById('ghDescInput').value.trim();
    if (!name) {
      showToast('请输入温室名称', 'warning');
      return;
    }
    var id = 'gh' + Date.now();
    var newGH = {
      id: id,
      name: name,
      desc: desc || '自定义温室',
      thresholds: { tempMin: 18, tempMax: 32, humMin: 40, humMax: 80 },
      current: { temp: rand(20, 28), hum: rand(50, 70) }
    };
    greenhouses.push(newGH);
    closeAddModal();
    selectGreenhouse(id);
    showToast('温室 "' + name + '" 已添加成功', 'success');
  };

  // ===== 刷新数据 =====
  window.refreshData = function() {
    greenhouses.forEach(function(gh) {
      gh.current.temp = rand(gh.current.temp - 2, gh.current.temp + 2);
      gh.current.hum = rand(gh.current.hum - 5, gh.current.hum + 5);
      gh.current.temp = Math.round(gh.current.temp * 10) / 10;
      gh.current.hum = Math.round(gh.current.hum * 10) / 10;
    });
    renderGreenhouseList();
    renderDashboard();
    renderTrendChart();
    renderGaugeChart();
    showToast('数据已刷新', 'success');
  };

  // ===== 导出数据 =====
  window.exportData = function() {
    var counts = { '24h': 48, '7d': 84, '30d': 60 };
    var intervals = { '24h': 1800000, '7d': 7200000, '30d': 43200000 };
    var count = counts[historyRange] || 48;
    var interval = intervals[historyRange] || 1800000;
    var data = generateHistoryData(currentGH, count, interval);
    var csv = '\uFEFF时间,温度(\u00B0C),湿度(%RH),温度状态,湿度状态\n';
    data.forEach(function(d) {
      var ts = checkStatus(d.temp, currentGH.thresholds.tempMin, currentGH.thresholds.tempMax);
      var hs = checkStatus(d.hum, currentGH.thresholds.humMin, currentGH.thresholds.humMax);
      csv += formatDateTime(d.time) + ',' + d.temp.toFixed(1) + ',' + d.hum.toFixed(1) + ',' + statusText(ts) + ',' + statusText(hs) + '\n';
    });
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = currentGH.name + '_历史数据_' + historyRange + '.csv';
    a.click();
    URL.revokeObjectURL(url);
    showToast('数据导出成功', 'success');
  };

  // ===== 自动模拟数据更新 =====
  setInterval(function() {
    greenhouses.forEach(function(gh) {
      gh.current.temp += rand(-0.3, 0.3);
      gh.current.hum += rand(-0.5, 0.5);
      gh.current.temp = Math.round(gh.current.temp * 10) / 10;
      gh.current.hum = Math.round(gh.current.hum * 10) / 10;
      // 检查是否需要告警
      var ts = checkStatus(gh.current.temp, gh.thresholds.tempMin, gh.thresholds.tempMax);
      var hs = checkStatus(gh.current.hum, gh.thresholds.humMin, gh.thresholds.humMax);
      if (ts === 'danger' || hs === 'danger') {
        var alertType = ts === 'danger' ? '温度超限告警' : '湿度超限告警';
        var alertDesc = ts === 'danger'
          ? gh.name + ' 温度 ' + gh.current.temp + '\u00B0C 超出阈值'
          : gh.name + ' 湿度 ' + gh.current.hum + '% 超出阈值';
        // 避免重复告警
        var lastAlert = alerts.find(function(a) { return a.ghId === gh.id && a.type === 'danger'; });
        if (!lastAlert || Date.now() - lastAlert.time > 300000) {
          alerts.unshift({
            id: 'alert-' + Date.now(),
            ghId: gh.id,
            ghName: gh.name,
            type: 'danger',
            title: alertType,
            desc: alertDesc,
            time: new Date()
          });
          updateAlertBadge();
          showToast(alertDesc, 'danger');
        }
      }
    });
    renderGreenhouseList();
    renderDashboard();
    renderTrendChart();
    renderGaugeChart();
  }, 5000);

  // ===== 弹窗点击外部关闭 =====
  document.getElementById('addModal').addEventListener('click', function(e) {
    if (e.target === this) closeAddModal();
  });

  // ===== 初始化 =====
  generateAlerts();
  renderGreenhouseList();
  renderDashboard();
  renderTrendChart();
  renderGaugeChart();

})();
