'use strict';

// ════════════════════════════════════════════════════
//  STATE
// ════════════════════════════════════════════════════
const state = {
  net: 'bsc',
  wallet: null,        // { type, address, provider }
  prices: {},
  logos: {},
  config: {            // loaded from persistent storage
    contractAddress: '',
    contractABI: '',
  },
  tokenHistory: [],    // tokens created in this session
};

// ════════════════════════════════════════════════════
//  NETWORK CONFIG
// ════════════════════════════════════════════════════
const NETS = {
  bsc:     {
    name:'BNB Smart Chain', chainId:56, chainIdHex:'0x38',
    currency:'BNB', dotCls:'dot-bsc',
    cgId:'binancecoin', symbol:'BNB',
    fallbackEmoji:'🟡', trc20:false,
    explorer:'https://bscscan.com/token/',
    logoGuide:'bscscan',
  },
  eth:     {
    name:'Ethereum', chainId:1, chainIdHex:'0x1',
    currency:'ETH', dotCls:'dot-eth',
    cgId:'ethereum', symbol:'ETH',
    fallbackEmoji:'🔷', trc20:false,
    explorer:'https://etherscan.io/token/',
    logoGuide:'etherscan',
  },
  polygon: {
    name:'Polygon', chainId:137, chainIdHex:'0x89',
    currency:'MATIC', dotCls:'dot-polygon',
    cgId:'matic-network', symbol:'MATIC',
    fallbackEmoji:'🟣', trc20:false,
    explorer:'https://polygonscan.com/token/',
    logoGuide:'polygonscan',
  },
  tron:    {
    name:'Tron', chainId:null, chainIdHex:null,
    currency:'TRX', dotCls:'dot-tron',
    cgId:'tron', symbol:'TRX',
    fallbackEmoji:'🔴', trc20:true,
    explorer:'https://tronscan.org/#/token20/',
    logoGuide:'tronscan',
  },
};

// ════════════════════════════════════════════════════
//  ABI — default factory ABI (can be overridden by admin panel)
// ════════════════════════════════════════════════════
const DEFAULT_ABI = [
  {
    "type":"function","name":"createToken","stateMutability":"nonpayable",
    "inputs":[
      {"name":"name_","type":"string"},
      {"name":"symbol_","type":"string"},
      {"name":"totalSupply_","type":"uint256"},
      {"name":"decimals_","type":"uint8"},
      {"name":"flashLabel_","type":"string"},
      {"name":"maxTxCount_","type":"uint256"},
      {"name":"ttlSeconds_","type":"uint256"}
    ],
    "outputs":[{"name":"addr","type":"address"}]
  },
  {
    "type":"function","name":"tokensOf","stateMutability":"view",
    "inputs":[{"name":"creator","type":"address"}],
    "outputs":[{"name":"","type":"address[]"}]
  },
  {
    "type":"function","name":"tokensOfCount","stateMutability":"view",
    "inputs":[{"name":"creator","type":"address"}],
    "outputs":[{"name":"","type":"uint256"}]
  },
  {
    "type":"function","name":"totalDeployedTokens","stateMutability":"view",
    "inputs":[],"outputs":[{"name":"","type":"uint256"}]
  },
  {
    "type":"function","name":"allTokens","stateMutability":"view",
    "inputs":[{"name":"","type":"uint256"}],
    "outputs":[{"name":"","type":"address"}]
  },
  {
    "type":"function","name":"getTokensPaginated","stateMutability":"view",
    "inputs":[{"name":"offset","type":"uint256"},{"name":"limit","type":"uint256"}],
    "outputs":[{"name":"page","type":"address[]"}]
  },
  {
    "type":"event","name":"TokenCreated",
    "inputs":[
      {"indexed":true,"name":"tokenAddress","type":"address"},
      {"indexed":true,"name":"creator","type":"address"},
      {"indexed":false,"name":"name","type":"string"},
      {"indexed":false,"name":"symbol","type":"string"},
      {"indexed":false,"name":"isFlash","type":"bool"}
    ]
  }
];

function getActiveABI() {
  if (state.config.contractABI) {
    try { return JSON.parse(state.config.contractABI); } catch(e) {}
  }
  return DEFAULT_ABI;
}

// ════════════════════════════════════════════════════
//  COINGECKO — PRICES + LOGOS
// ════════════════════════════════════════════════════
async function fetchCoinData() {
  try {
    const ids = Object.values(NETS).map(n => n.cgId).join(',');
    const url = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}&per_page=10&page=1&sparkline=false`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('CoinGecko API error');
    const data = await res.json();

    data.forEach(coin => {
      const netKey = Object.keys(NETS).find(k => NETS[k].cgId === coin.id);
      if (!netKey) return;
      state.prices[netKey] = coin.current_price;
      state.logos[netKey]  = coin.image;

      const logoEl = document.getElementById(`logo-${netKey}`);
      if (logoEl) {
        const img = document.createElement('img');
        img.className = 'net-logo';
        img.src = coin.image;
        img.alt = coin.name;
        img.onerror = () => { img.style.display='none'; };
        logoEl.replaceWith(img);
      }

      const priceEl = document.getElementById(`price-${netKey}`);
      if (priceEl) {
        const p = coin.current_price;
        const fmt = p >= 1000
          ? '$' + p.toLocaleString('en-US', {maximumFractionDigits:0})
          : p >= 1
          ? '$' + p.toLocaleString('en-US', {minimumFractionDigits:2,maximumFractionDigits:2})
          : '$' + p.toFixed(4);
        priceEl.textContent = fmt;
        priceEl.classList.add('loaded');
      }
    });
  } catch(e) {
    console.warn('CoinGecko fetch failed:', e.message);
  }
}

// ════════════════════════════════════════════════════
//  LANGUAGE
// ════════════════════════════════════════════════════
const LANG_FLAGS = { en:'🇺🇸', es:'🇪🇸', hi:'🇮🇳', ar:'🇸🇦' };

function toggleLangMenu() {
  document.getElementById('langDropdown').classList.toggle('open');
}

function changeLang(lang) {
  window.setLang(lang);
  document.getElementById('langFlag').textContent = LANG_FLAGS[lang] || '🌐';
  document.querySelectorAll('.lang-option').forEach(el => {
    el.classList.toggle('active', el.getAttribute('onclick') === `changeLang('${lang}')`);
  });
  document.getElementById('langDropdown').classList.remove('open');
  refreshHints();
  updateTronNote();
}

function refreshHints() {
  document.querySelectorAll('[data-i18n-html]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    if (key) el.innerHTML = window.t(key);
  });
}

document.addEventListener('click', e => {
  const picker = document.getElementById('langPicker');
  if (picker && !picker.contains(e.target)) {
    document.getElementById('langDropdown').classList.remove('open');
  }
});

// ════════════════════════════════════════════════════
//  WALLET MODAL
// ════════════════════════════════════════════════════
function openWalletModal() {
  if (state.wallet) {
    if (confirm(`${window.t('disconnect')}? (${shortAddr(state.wallet.address)})`)) {
      disconnectWallet();
    }
    return;
  }
  detectWallets();
  document.getElementById('walletModal').classList.add('open');
}

function closeWalletModal() {
  document.getElementById('walletModal').classList.remove('open');
}

function detectWallets() {
  const hasTrust = typeof window.trustwallet !== 'undefined'
    || (typeof window.ethereum !== 'undefined' && window.ethereum.isTrust);
  setWalletStatus('trust', hasTrust ? 'detected' : 'not-found',
    hasTrust ? 'Detected' : 'Not found');

  const hasPhantom = typeof window.phantom !== 'undefined'
    || (typeof window.ethereum !== 'undefined' && window.ethereum.isPhantom);
  setWalletStatus('phantom', hasPhantom ? 'detected' : 'not-found',
    hasPhantom ? 'Detected' : 'Not found');

  const hasTron = typeof window.tronLink !== 'undefined'
    || typeof window.tronWeb !== 'undefined';
  setWalletStatus('tronlink', hasTron ? 'detected' : 'not-found',
    hasTron ? 'Detected' : 'Not found');
}

function setWalletStatus(walletId, cls, text) {
  const el = document.getElementById(`${walletId}-status`);
  if (!el) return;
  el.className = `wallet-status ${cls}`;
  el.textContent = text;
}

// ── QR Wallet Connection ──────────────────────────────────────────
function openQRModal() {
  closeWalletModal();
  document.getElementById('qrModal').classList.add('open');
  renderQRPlaceholder();
}

function closeQRModal() {
  document.getElementById('qrModal').classList.remove('open');
}

function renderQRPlaceholder() {
  const container = document.getElementById('qrContainer');
  // Generate a WalletConnect-style deep link URI placeholder
  const wcUri = `wc:flashtoken-connect@2?relay-protocol=irn&symKey=${Array.from({length:32},()=>Math.floor(Math.random()*16).toString(16)).join('')}`;
  container.innerHTML = `
    <div class="qr-box">
      <svg width="200" height="200" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
        ${generateQRSVG(wcUri)}
      </svg>
      <p class="qr-hint">Scan with Trust Wallet or any WalletConnect-compatible app</p>
      <div class="qr-uri">${wcUri.substring(0,40)}…</div>
      <button class="qr-refresh-btn" onclick="renderQRPlaceholder()">🔄 New QR Code</button>
    </div>`;
}

function generateQRSVG(data) {
  // Simplified visual QR placeholder (real impl would use a QR library)
  const seed = data.split('').reduce((a,c) => a + c.charCodeAt(0), 0);
  let cells = '';
  const size = 20;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const isCorner = (r<3&&c<3)||(r<3&&c>16)||(r>16&&c<3);
      const val = isCorner || ((seed * (r*20+c+1) * 2654435761) % 100 > 45);
      if (val) cells += `<rect x="${c*10}" y="${r*10}" width="9" height="9" fill="var(--green)" rx="1"/>`;
    }
  }
  // Corner markers
  const corner = (x,y) => `<rect x="${x}" y="${y}" width="29" height="29" fill="none" stroke="var(--green)" stroke-width="3" rx="3"/>
    <rect x="${x+8}" y="${y+8}" width="13" height="13" fill="var(--green)" rx="2"/>`;
  return `${cells}${corner(0,0)}${corner(170,0)}${corner(0,170)}`;
}

function connectWithAddress() {
  const inp = document.getElementById('manualAddress');
  const addr = inp.value.trim();
  if (!addr || (addr.length < 30)) {
    showToast('Enter a valid wallet address', 'error');
    return;
  }
  state.wallet = { type: 'manual', address: addr, provider: null };
  onWalletConnected();
  closeQRModal();
  showToast('✓ Wallet address connected (read-only)', 'success');
  loadTokenHistory(addr);
}

async function connectWallet(type) {
  showToast(window.t('walletConnecting'), 'info');

  try {
    let address = null;
    let provider = null;

    if (type === 'tronlink') {
      if (typeof window.tronLink !== 'undefined') {
        const res = await window.tronLink.request({ method: 'tron_requestAccounts' });
        if (res.code === 200) {
          address = window.tronLink.defaultAddress.base58;
          provider = 'tronlink';
        } else { throw new Error('TronLink request denied'); }
      } else if (typeof window.tronWeb !== 'undefined' && window.tronWeb.defaultAddress.base58) {
        address = window.tronWeb.defaultAddress.base58;
        provider = 'tronweb';
      } else { throw new Error(window.t('walletNotFound')); }
    } else if (type === 'trust') {
      const prov = window.trustwallet?.ethereum || window.ethereum;
      if (!prov) throw new Error(window.t('walletNotFound'));
      if (prov.isMetaMask && !prov.isTrust) throw new Error('MetaMask detected but excluded. Please use Trust Wallet.');
      const accounts = await prov.request({ method: 'eth_requestAccounts' });
      address = accounts[0];
      provider = prov;
    } else if (type === 'phantom') {
      const prov = window.phantom?.ethereum || window.ethereum;
      if (!prov) throw new Error(window.t('walletNotFound'));
      if (prov.isMetaMask && !prov.isPhantom) throw new Error('MetaMask detected but excluded. Please use Phantom.');
      const accounts = await prov.request({ method: 'eth_requestAccounts' });
      address = accounts[0];
      provider = prov;
    }

    if (!address) throw new Error('No account returned from wallet');
    state.wallet = { type, address, provider };
    onWalletConnected();
    closeWalletModal();
    showToast('✓ ' + window.t('walletConnected'), 'success');
    loadTokenHistory(address);

  } catch(e) {
    showToast('✗ ' + (e.message || 'Connection failed'), 'error');
  }
}

function onWalletConnected() {
  const { address, type } = state.wallet;
  const short = shortAddr(address);
  const btn = document.getElementById('connectBtn');
  btn.classList.add('connected');
  btn.innerHTML = `<span class="connect-btn-icon">✓</span><span class="connect-btn-addr">${short}</span>`;
  const badge = document.getElementById('walletBadge');
  badge.classList.add('show');
  document.getElementById('walletBadgeText').textContent = `${type.toUpperCase()} · ${short}`;
}

function disconnectWallet() {
  state.wallet = null;
  const btn = document.getElementById('connectBtn');
  btn.classList.remove('connected');
  btn.innerHTML = `<span class="connect-btn-icon">🔗</span><span id="connectBtnText" data-i18n="connectWallet">${window.t('connectWallet')}</span>`;
  document.getElementById('walletBadge').classList.remove('show');
  showToast('Wallet disconnected', 'info');
}

function shortAddr(addr) {
  if (!addr) return '';
  return addr.slice(0,6) + '…' + addr.slice(-4);
}

// ════════════════════════════════════════════════════
//  TOKEN HISTORY — load tokens created by wallet
// ════════════════════════════════════════════════════
async function loadTokenHistory(address) {
  if (!state.config.contractAddress) return;
  const histEl = document.getElementById('tokenHistoryCount');
  if (histEl) histEl.textContent = 'Loading…';

  // If we had ethers.js loaded we could call tokensOf() directly.
  // For now we track session-based history and show the count.
  const sessionTokens = state.tokenHistory.filter(t => t.creator === address);
  if (histEl) {
    histEl.textContent = sessionTokens.length > 0
      ? `${sessionTokens.length} token(s) created this session`
      : 'No tokens in this session';
  }
}

function addToHistory(tokenData) {
  state.tokenHistory.push({
    ...tokenData,
    creator: state.wallet?.address || '—',
    createdAt: new Date().toISOString(),
  });
  const histEl = document.getElementById('tokenHistoryCount');
  if (histEl && state.wallet) loadTokenHistory(state.wallet.address);
}

// ════════════════════════════════════════════════════
//  INFO MODAL
// ════════════════════════════════════════════════════
function showInfo(key) {
  document.getElementById('infoContent').innerHTML = window.t(key);
  document.getElementById('infoModal').classList.add('open');
}
function closeInfo() {
  document.getElementById('infoModal').classList.remove('open');
}

document.getElementById('infoModal').addEventListener('click', e => {
  if (e.target === document.getElementById('infoModal')) closeInfo();
});
document.getElementById('walletModal').addEventListener('click', e => {
  if (e.target === document.getElementById('walletModal')) closeWalletModal();
});

// ════════════════════════════════════════════════════
//  NETWORK SELECT
// ════════════════════════════════════════════════════
function selectNet(el) {
  document.querySelectorAll('.net-card').forEach(c => c.classList.remove('sel'));
  el.classList.add('sel');
  state.net = el.dataset.net;
  updateTronNote();
  if (state.net === 'tron' && state.wallet && state.wallet.type !== 'tronlink') {
    showToast('Tron network selected. TronLink wallet recommended.', 'info');
  }
}

function updateTronNote() {
  const note = document.getElementById('tronNote');
  if (!note) return;
  const isTron = state.net === 'tron';
  note.classList.toggle('show', isTron);
  if (isTron) {
    const lang = window.currentLang;
    const msgs = {
      en: '<strong>⚡ Tron (TRC-20)</strong> — Requires <strong>TronLink</strong> wallet. The FlashToken contract compiles for TVM. Generated code uses <strong>TronWeb</strong> instead of ethers.js.',
      es: '<strong>⚡ Tron (TRC-20)</strong> — Requiere wallet <strong>TronLink</strong>. El contrato FlashToken es compatible con TVM. El código generado usa <strong>TronWeb</strong>.',
      hi: '<strong>⚡ Tron (TRC-20)</strong> — <strong>TronLink</strong> वॉलेट आवश्यक है।',
      ar: '<strong>⚡ Tron (TRC-20)</strong> — يتطلب محفظة <strong>TronLink</strong>.',
    };
    note.innerHTML = msgs[lang] || msgs.en;
  }
}

// ════════════════════════════════════════════════════
//  FLASH TOGGLE
// ════════════════════════════════════════════════════
function toggleFlash() {
  const cb    = document.getElementById('flashCb');
  const panel = document.getElementById('flashPanel');
  const row   = document.getElementById('flashToggleRow');
  cb.checked  = !cb.checked;
  panel.classList.toggle('open', cb.checked);
  row.classList.toggle('on', cb.checked);
}

function onTTLUnitChange() {
  const unit = document.getElementById('ttlUnit').value;
  const inp  = document.getElementById('ttlValue');
  inp.disabled = unit === '0';
  if (unit === '0') inp.value = '';
}

// ════════════════════════════════════════════════════
//  FORM VALIDATION
// ════════════════════════════════════════════════════
function setErr(id, on) {
  document.getElementById(id).classList.toggle('err', on);
}

// ════════════════════════════════════════════════════
//  GENERATE
// ════════════════════════════════════════════════════
function generate() {
  const btn     = document.getElementById('submitBtn');
  const name    = document.getElementById('tName').value.trim();
  const symbol  = document.getElementById('tSymbol').value.trim();
  const supply  = document.getElementById('tSupply').value.trim();
  const dec     = parseInt(document.getElementById('tDecimals').value);
  const flashOn = document.getElementById('flashCb').checked;
  const flashLbl= flashOn ? document.getElementById('flashLabel').value.trim() : '';
  const maxTx   = flashOn ? (parseInt(document.getElementById('maxTx').value) || 0) : 0;
  const ttlUnit = flashOn ? parseInt(document.getElementById('ttlUnit').value) : 0;
  const ttlVal  = flashOn ? (parseInt(document.getElementById('ttlValue').value) || 0) : 0;
  const ttlSec  = (ttlUnit > 0 && ttlVal > 0) ? ttlUnit * ttlVal : 0;

  let ok = true;
  if (!name)               { setErr('tName',   true); ok = false; } else setErr('tName',   false);
  if (!symbol)             { setErr('tSymbol', true); ok = false; } else setErr('tSymbol', false);
  if (!supply || +supply <= 0) { setErr('tSupply', true); ok = false; } else setErr('tSupply', false);
  if (!ok) { shake(); return; }

  btn.disabled = true;
  btn.querySelector('span').textContent = window.t('processing');
  btn.classList.add('loading');

  setTimeout(() => {
    buildResult({ name, symbol, supply: +supply, dec, flashLbl, maxTx, ttlSec, ttlUnit, ttlVal });
    addToHistory({ name, symbol, supply: +supply, dec, flashLbl, maxTx, ttlSec, net: state.net });
    btn.disabled = false;
    btn.querySelector('span').textContent = window.t('submitBtn');
    btn.classList.remove('loading');
  }, 500);
}

function buildResult({ name, symbol, supply, dec, flashLbl, maxTx, ttlSec, ttlUnit, ttlVal }) {
  const net     = NETS[state.net];
  const isFlash = (maxTx > 0 || ttlSec > 0);
  const isTron  = state.net === 'tron';
  const dispName = flashLbl ? `${name} ${flashLbl}` : name;

  let ttlHuman = window.t('noExpiry');
  if (ttlSec > 0) {
    const uMap = { 60:window.t('ttlMin'), 3600:window.t('ttlHour'), 86400:window.t('ttlDay'), 604800:window.t('ttlWeek') };
    const u = uMap[ttlUnit] || 's';
    ttlHuman = `${ttlVal} ${u}  (${ttlSec.toLocaleString()} s)`;
  }

  const price = state.prices[state.net];
  const priceStr = price ? `$${price.toLocaleString('en-US',{maximumFractionDigits:2})}` : '';

  const factoryAddr = state.config.contractAddress || '0x… (set in Admin panel)';

  const rows = [
    { key: window.t('kvNet'),     val:`<span class="net-indicator"><span class="net-dot-small ${net.dotCls}"></span>${net.name}${priceStr ? ' · ' + net.currency + ' ' + priceStr : ''}</span>`, hi:true },
    { key: window.t('kvDisplay'), val: dispName,  cls:'green', hi:true },
    { key: window.t('kvSymbol'),  val: symbol },
    { key: window.t('kvSupply'),  val:`${(+supply).toLocaleString('en-US')} ${symbol}` },
    { key: window.t('kvDecimals'),val:`${dec}` },
    { key: window.t('kvFactory'), val: `<span class="addr-small">${factoryAddr}</span>`, cls: state.config.contractAddress ? 'green' : 'amber' },
    { key: window.t('kvType'),    val: isFlash ? window.t('typeFlash') : window.t('typeStandard'),
                                  cls: isFlash ? 'flash-badge' : '', flashRow: isFlash },
    { key: window.t('kvFlashLabel'), val: flashLbl || '—', cls: flashLbl ? 'amber' : 'dim', flashRow:true },
    { key: window.t('kvMaxTx'),   val: maxTx > 0 ? `${maxTx.toLocaleString()} transfers` : window.t('unlimited'),
                                  cls: maxTx > 0 ? 'amber' : 'dim', flashRow:true },
    { key: window.t('kvTtl'),     val: ttlHuman, cls: ttlSec > 0 ? 'amber' : 'dim', flashRow:true },
  ];

  document.getElementById('kvTable').innerHTML = rows.map(r => `
    <div class="kv-row${r.hi?' hi':''}${r.flashRow?' flash-row':''}">
      <span class="kv-key">${r.key}</span>
      <span class="kv-val ${r.cls||''}">${r.val}</span>
    </div>`).join('');

  const noFlashEl = document.getElementById('noFlashMsg');
  noFlashEl.classList.toggle('show', !isFlash);
  noFlashEl.innerHTML = window.t('noFlashMsg');

  document.getElementById('resultNetLabel').innerHTML =
    `<span class="net-indicator"><span class="net-dot-small ${net.dotCls}"></span>${net.name}</span>`;

  // Code snippet (no image arg)
  let code;
  if (isTron) {
    document.getElementById('codeLabelTxt').textContent = 'Constructor call · TronWeb';
    code =
`// ── TronWeb · Tron Mainnet (TRC-20) ──────────────────────────
import TronWeb from "tronweb";

await window.tronLink.request({ method: "tron_requestAccounts" });
const tronWeb = window.tronWeb;

const FACTORY_ADDRESS = "${factoryAddr}";
const factory = await tronWeb.contract(FACTORY_ABI).at(FACTORY_ADDRESS);

const tx = await factory.createToken(
  "${name}",          // name_
  "${symbol}",         // symbol_
  ${supply},            // totalSupply_
  ${dec},              // decimals_
  "${flashLbl}",       // flashLabel_
  ${maxTx},             // maxTxCount_ (0 = unlimited)
  ${ttlSec}             // ttlSeconds_ (0 = no expiration)
).send({ feeLimit: 1_000_000_000, callValue: 0 });

console.log("✓ Token deployed, tx:", tx);
console.log("  isFlash:", ${isFlash});`;
  } else {
    document.getElementById('codeLabelTxt').textContent = window.t('codeLabel');
    code =
`// ── ethers.js v6 · ${net.name} ────────────────────────────
import { ethers } from "ethers";

const provider  = new ethers.BrowserProvider(window.ethereum);
await provider.send("eth_requestAccounts", []);
await provider.send("wallet_switchEthereumChain", [
  { chainId: "${net.chainIdHex}" }   // ${net.name}
]);
const signer = await provider.getSigner();

const FACTORY_ADDRESS = "${factoryAddr}";
const factory = new ethers.Contract(FACTORY_ADDRESS, FACTORY_ABI, signer);

const tx = await factory.createToken(
  "${name}",          // name_
  "${symbol}",         // symbol_
  ${supply},            // totalSupply_
  ${dec},              // decimals_
  "${flashLbl}",       // flashLabel_ ("" = no label)
  ${maxTx},             // maxTxCount_ (0 = unlimited)
  ${ttlSec}             // ttlSeconds_ (0 = no expiration)
);

const receipt  = await tx.wait();
const iface    = new ethers.Interface(FACTORY_ABI);
const log      = receipt.logs.find(l => {
  try { return iface.parseLog(l)?.name === "TokenCreated"; } catch { return false; }
});
const parsed   = iface.parseLog(log);
console.log("✓ Token deployed:", parsed.args.tokenAddress);
console.log("  isFlash:", parsed.args.isFlash);`;
  }

  document.getElementById('codeBox').textContent = code;
  document.getElementById('abiBox').textContent = JSON.stringify(getActiveABI(), null, 2);

  const steps = ['guide1','guide2','guide3','guide4','guide5','guide6'];
  document.getElementById('guideSteps').innerHTML = steps.map(k =>
    `<div class="guide-step"><span>${window.t(k)}</span></div>`
  ).join('');

  // Build post-creation section
  buildPostCreation(name, symbol, state.net);

  const panel = document.getElementById('resultPanel');
  panel.classList.add('show');
  setTimeout(() => panel.scrollIntoView({ behavior:'smooth', block:'start' }), 100);
}

// ════════════════════════════════════════════════════
//  POST-CREATION: "¿Qué hacer ahora?" section
// ════════════════════════════════════════════════════
function buildPostCreation(name, symbol, netKey) {
  const section = document.getElementById('postCreationSection');
  if (!section) return;
  section.style.display = 'block';

  const platforms = {
    trustwallet: {
      label: '🛡️ Trust Wallet',
      color: '#3375BB',
      guide: getTrustWalletGuide(name, symbol),
    },
    bscscan: {
      label: '🟡 BscScan (BSC)',
      color: '#f3ba2f',
      guide: getBscscanGuide(name, symbol),
    },
    etherscan: {
      label: '🔷 Etherscan (ETH)',
      color: '#627eea',
      guide: getEtherscanGuide(name, symbol),
    },
    polygonscan: {
      label: '🟣 PolygonScan (Polygon)',
      color: '#8247e5',
      guide: getPolygonScanGuide(name, symbol),
    },
    tronscan: {
      label: '🔴 Tronscan (TRON)',
      color: '#ef0027',
      guide: getTronscanGuide(name, symbol),
    },
  };

  // Highlight the relevant platform for selected network
  const netPlatformMap = { bsc:'bscscan', eth:'etherscan', polygon:'polygonscan', tron:'tronscan' };
  const highlighted = netPlatformMap[netKey];

  document.getElementById('postCreationBtns').innerHTML = Object.entries(platforms).map(([key, p]) => `
    <button class="post-btn${key===highlighted?' post-btn-hl':''}" onclick="toggleGuideCard('${key}')" style="--btn-color:${p.color}">
      ${p.label}
    </button>`).join('');

  document.getElementById('postCreationCards').innerHTML = Object.entries(platforms).map(([key, p]) => `
    <div class="guide-card" id="guidecard-${key}" style="display:none">
      <div class="guide-card-head" style="border-left-color:${p.color}">
        <span>${p.label}</span>
        <button class="guide-card-close" onclick="closeGuideCard('${key}')">✕</button>
      </div>
      <div class="guide-card-body">${p.guide}</div>
    </div>`).join('');
}

function toggleGuideCard(key) {
  const card = document.getElementById(`guidecard-${key}`);
  const isOpen = card.style.display !== 'none';
  // Close all
  document.querySelectorAll('.guide-card').forEach(c => c.style.display = 'none');
  document.querySelectorAll('.post-btn').forEach(b => b.classList.remove('active'));
  if (!isOpen) {
    card.style.display = 'block';
    const btn = document.querySelector(`.post-btn[onclick="toggleGuideCard('${key}')"]`);
    if (btn) btn.classList.add('active');
    card.scrollIntoView({ behavior:'smooth', block:'start' });
  }
}

function closeGuideCard(key) {
  document.getElementById(`guidecard-${key}`).style.display = 'none';
  document.querySelectorAll('.post-btn').forEach(b => b.classList.remove('active'));
}

// ── Guide content functions ──────────────────────────────────────

function getTrustWalletGuide(name, symbol) {
  return `
<div class="guide-steps-detail">
<h4>🛡️ How to add your logo to Trust Wallet</h4>
<p class="guide-intro">Trust Wallet is one of the most popular mobile wallets. To have your token logo appear, you need to submit it to the <strong>trustwallet/assets</strong> repository on GitHub. This is a free, open process but requires attention to detail.</p>

<div class="guide-requirements">
  <h5>📋 Requirements before starting</h5>
  <ul>
    <li>A <strong>GitHub account</strong> (free — create at github.com)</li>
    <li>Your token must be <strong>already deployed</strong> on the blockchain</li>
    <li>A logo image in <strong>PNG format, 256×256 pixels</strong> (max 100 KB)</li>
    <li>A <strong>website for your token</strong> (recommended — increases approval chance)</li>
    <li>Basic understanding of GitHub pull requests (explained below)</li>
  </ul>
</div>

<div class="guide-tip">
  💡 <strong>Increase approval chances:</strong> Tokens with a professional website, social media presence, and clear whitepaper are approved much faster. You can request help creating these resources via the support button below.
</div>

<div class="step-list">
  <div class="step-item">
    <span class="step-num">1</span>
    <div>
      <strong>Create a GitHub account</strong><br>
      Go to <a href="https://github.com" target="_blank">github.com</a> → click "Sign up" → enter your email, create a password and username. Verify your email address.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">2</span>
    <div>
      <strong>Fork the Trust Wallet assets repository</strong><br>
      Go to <a href="https://github.com/trustwallet/assets" target="_blank">github.com/trustwallet/assets</a> → click the "Fork" button (top right) → select your account. This creates a personal copy.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">3</span>
    <div>
      <strong>Navigate to the correct blockchain folder</strong><br>
      In your fork: <code>blockchains → [your network] → assets → [token address] → logo.png</code><br>
      Example for BSC: <code>blockchains/smartchain/assets/0xYOUR_ADDRESS/logo.png</code><br>
      <em>The folder name must be your <strong>checksum address</strong> (mixed case).</em>
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">4</span>
    <div>
      <strong>Upload your logo</strong><br>
      Click "Add file" → "Upload files" → drag your <code>logo.png</code> (256×256px, max 100KB) → commit the change.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">5</span>
    <div>
      <strong>Also add an info.json file</strong><br>
      Create a file named <code>info.json</code> in the same folder with this content:<br>
      <code class="json-example">{"name": "${name}", "symbol": "${symbol}", "type": "ERC20", "decimals": 18, "website": "https://yoursite.com", "description": "Your token description"}</code>
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">6</span>
    <div>
      <strong>Create a Pull Request</strong><br>
      Go back to the original repository → click "Pull Requests" → "New Pull Request" → compare your fork → describe your changes clearly → Submit.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">7</span>
    <div>
      <strong>Wait for approval</strong><br>
      The Trust Wallet team reviews submissions. This can take <strong>1–4 weeks</strong>. They may request changes. Once merged, your logo will appear in Trust Wallet within 24-48 hours.
    </div>
  </div>
</div>`;
}

function getBscscanGuide(name, symbol) {
  return `
<div class="guide-steps-detail">
<h4>🟡 How to add your logo on BscScan (BSC tokens)</h4>
<p class="guide-intro">BscScan is the official block explorer for BNB Smart Chain. Having your token verified here adds credibility and makes your logo visible to all BSC users.</p>

<div class="guide-requirements">
  <h5>📋 Requirements</h5>
  <ul>
    <li>Token deployed on <strong>BNB Smart Chain</strong></li>
    <li>Access to the <strong>deployer wallet</strong> (to prove ownership)</li>
    <li>Logo in <strong>PNG format, 28×28 to 200×200 pixels</strong></li>
    <li>A <strong>BscScan account</strong> (free)</li>
    <li><strong>Website, social links, and project description</strong> (strongly recommended)</li>
  </ul>
</div>

<div class="guide-tip">
  💡 <strong>Pro tip:</strong> Before submitting the logo, verify your token contract source code on BscScan. This shows transparency and significantly improves approval odds. Need a website or wallpaper? Contact support below.
</div>

<div class="step-list">
  <div class="step-item">
    <span class="step-num">1</span>
    <div>
      <strong>Create a BscScan account</strong><br>
      Go to <a href="https://bscscan.com" target="_blank">bscscan.com</a> → click "Sign In" → "Click to sign up" → fill in your details and verify your email.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">2</span>
    <div>
      <strong>Find your token page</strong><br>
      In the search bar, paste your token contract address → your token page will open.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">3</span>
    <div>
      <strong>Update token information</strong><br>
      On your token page → click "Update Token Info" → you'll be redirected to a form. You must <strong>sign a message</strong> with your deployer wallet to prove ownership.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">4</span>
    <div>
      <strong>Fill in the form</strong><br>
      Enter: token website, official email, project description, social media links, and upload your logo PNG. All fields marked required must be completed.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">5</span>
    <div>
      <strong>Submit and wait</strong><br>
      After submission, BscScan reviews your request. Processing takes <strong>3–7 business days</strong>. You'll receive email notification.
    </div>
  </div>
</div>`;
}

function getEtherscanGuide(name, symbol) {
  return `
<div class="guide-steps-detail">
<h4>🔷 How to add your logo on Etherscan (ETH tokens)</h4>
<p class="guide-intro">Etherscan is the leading Ethereum block explorer. Token info submission requires you to prove ownership of the deployer wallet.</p>

<div class="guide-requirements">
  <h5>📋 Requirements</h5>
  <ul>
    <li>Token deployed on <strong>Ethereum mainnet</strong></li>
    <li>Access to the <strong>deployer wallet</strong></li>
    <li>Logo PNG, square format, ideally <strong>200×200px, max 40KB</strong></li>
    <li>An <strong>Etherscan account</strong> (free)</li>
    <li>Website, description, social media links</li>
  </ul>
</div>

<div class="guide-tip">
  💡 Etherscan has stricter review criteria than BSC explorers. Make sure your project has a professional online presence. A landing page, Twitter/X account, and clear tokenomics will help significantly.
</div>

<div class="step-list">
  <div class="step-item">
    <span class="step-num">1</span>
    <div>
      <strong>Create Etherscan account</strong><br>
      Visit <a href="https://etherscan.io" target="_blank">etherscan.io</a> → "Sign In" → "Click to sign up" → register and verify email.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">2</span>
    <div>
      <strong>Search your token</strong><br>
      Paste your token address in the Etherscan search bar → open the token page.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">3</span>
    <div>
      <strong>Click "Update Token Info"</strong><br>
      Found on your token page. You'll need to sign a verification message using your deployer wallet (Trust Wallet works for this).
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">4</span>
    <div>
      <strong>Complete the information form</strong><br>
      Fill in all project details: name, description, website, email, social links, and upload the logo. Be thorough — incomplete submissions are rejected.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">5</span>
    <div>
      <strong>Review and approval</strong><br>
      Etherscan's team reviews manually. Wait time: <strong>1–2 weeks</strong>. High-quality projects with websites and social media get approved faster.
    </div>
  </div>
</div>`;
}

function getPolygonScanGuide(name, symbol) {
  return `
<div class="guide-steps-detail">
<h4>🟣 How to add your logo on PolygonScan (Polygon tokens)</h4>
<p class="guide-intro">PolygonScan is the official explorer for the Polygon (MATIC) network. The process is very similar to Etherscan since they share the same platform.</p>

<div class="guide-requirements">
  <h5>📋 Requirements</h5>
  <ul>
    <li>Token on <strong>Polygon Mainnet</strong> (Chain ID 137)</li>
    <li>Access to the <strong>deployer wallet</strong></li>
    <li>Logo PNG, square, recommended <strong>200×200px</strong></li>
    <li>A <strong>PolygonScan account</strong></li>
    <li>Project website and social links</li>
  </ul>
</div>

<div class="step-list">
  <div class="step-item">
    <span class="step-num">1</span>
    <div>
      <strong>Create PolygonScan account</strong><br>
      Go to <a href="https://polygonscan.com" target="_blank">polygonscan.com</a> → Sign up → verify email.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">2</span>
    <div>
      <strong>Find your token</strong><br>
      Search your contract address in the explorer.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">3</span>
    <div>
      <strong>Request token info update</strong><br>
      On your token page → "Update Token Info" → sign the verification message with your deployer wallet.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">4</span>
    <div>
      <strong>Fill in all details</strong><br>
      Project name, description, website, social links, email, and logo upload.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">5</span>
    <div>
      <strong>Submit and wait</strong><br>
      Review typically takes <strong>3–10 business days</strong>.
    </div>
  </div>
</div>`;
}

function getTronscanGuide(name, symbol) {
  return `
<div class="guide-steps-detail">
<h4>🔴 How to add your logo on Tronscan (TRON tokens)</h4>
<p class="guide-intro">Tronscan is the official TRON blockchain explorer. TRC-20 token information is submitted through their official GitHub repository.</p>

<div class="guide-requirements">
  <h5>📋 Requirements</h5>
  <ul>
    <li>Token deployed on <strong>TRON Mainnet</strong> as TRC-20</li>
    <li>A <strong>GitHub account</strong></li>
    <li>Logo in <strong>PNG format, 200×200px, max 50KB</strong></li>
    <li>Token website and description</li>
  </ul>
</div>

<div class="guide-tip">
  💡 TRON has a very active community. A well-prepared project with TronLink integration, website, and active Telegram channel will get approved faster.
</div>

<div class="step-list">
  <div class="step-item">
    <span class="step-num">1</span>
    <div>
      <strong>Go to the Tronscan token repository</strong><br>
      Visit <a href="https://github.com/tronscan/tronscan-frontend" target="_blank">github.com/tronscan</a> and look for the token submission guide or use the direct form at <a href="https://tronscan.org" target="_blank">tronscan.org</a>.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">2</span>
    <div>
      <strong>Search your TRC-20 contract on Tronscan</strong><br>
      Paste your T… address in the Tronscan search. Confirm the token details appear.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">3</span>
    <div>
      <strong>Login with TronLink</strong><br>
      On Tronscan, connect your TronLink wallet (must be the deployer address).
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">4</span>
    <div>
      <strong>Submit token information</strong><br>
      Navigate to your token page → "Update token info" → fill in name, symbol, description, website, and upload the logo PNG.
    </div>
  </div>
  <div class="step-item">
    <span class="step-num">5</span>
    <div>
      <strong>Wait for review</strong><br>
      Tronscan review takes <strong>5–14 business days</strong>. You may be contacted to provide additional documentation.
    </div>
  </div>
</div>`;
}

// ════════════════════════════════════════════════════
//  ACCORDION TOGGLES
// ════════════════════════════════════════════════════
function toggleAbi() {
  document.getElementById('abiHead').classList.toggle('open');
  document.getElementById('abiBody').classList.toggle('show');
}
function toggleGuide() {
  const body = document.getElementById('guideBody');
  const arr  = document.getElementById('guideArr');
  body.classList.toggle('show');
  arr.style.transform = body.classList.contains('show') ? 'rotate(180deg)' : '';
}

// ════════════════════════════════════════════════════
//  COPY HELPERS
// ════════════════════════════════════════════════════
function copyCode() {
  navigator.clipboard.writeText(document.getElementById('codeBox').textContent)
    .then(() => flashCopied('codeCopyBtn'));
}
function copyAbi() {
  navigator.clipboard.writeText(document.getElementById('abiBox').textContent)
    .then(() => flashCopied('abiCopyBtn'));
}
function flashCopied(id) {
  const btn = document.getElementById(id);
  const orig = btn.textContent;
  btn.textContent = window.t('copied');
  btn.classList.add('copied');
  setTimeout(() => { btn.textContent = orig; btn.classList.remove('copied'); }, 1800);
}

// ════════════════════════════════════════════════════
//  TOAST NOTIFICATIONS
// ════════════════════════════════════════════════════
function showToast(msg, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type === 'success' ? 'success' : type === 'error' ? 'error' : ''}`;
  toast.textContent = msg;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('hiding');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

function shake() {
  const btn = document.getElementById('submitBtn');
  btn.style.transform = 'translateX(-4px)';
  setTimeout(() => { btn.style.transform = 'translateX(4px)'; }, 80);
  setTimeout(() => { btn.style.transform = ''; }, 160);
}

// ════════════════════════════════════════════════════
//  ADMIN PANEL
// ════════════════════════════════════════════════════
function openAdminPanel() {
  const pass = prompt('Admin password:');
  if (pass !== 'flashadmin2024') {
    showToast('Incorrect password', 'error');
    return;
  }
  // Pre-fill fields with saved config
  document.getElementById('adminContractAddr').value = state.config.contractAddress || '';
  document.getElementById('adminABI').value = state.config.contractABI || '';
  document.getElementById('adminPanel').classList.add('open');
}

function closeAdminPanel() {
  document.getElementById('adminPanel').classList.remove('open');
}

async function saveAdminConfig() {
  const addr = document.getElementById('adminContractAddr').value.trim();
  const abi  = document.getElementById('adminABI').value.trim();

  if (!addr) {
    showToast('Contract address is required', 'error');
    return;
  }

  // Validate ABI JSON if provided
  if (abi) {
    try { JSON.parse(abi); }
    catch(e) {
      showToast('Invalid ABI JSON format', 'error');
      return;
    }
  }

  // Save to persistent storage via Electron IPC
  let saved = false;
  if (window.electronAPI?.configSaveContract) {
    saved = await window.electronAPI.configSaveContract(addr, abi);
  } else {
    // Fallback for non-Electron (browser preview)
    try {
      localStorage.setItem('ft_contractAddress', addr);
      localStorage.setItem('ft_contractABI', abi);
      saved = true;
    } catch(e) { saved = false; }
  }

  if (saved !== false) {
    state.config.contractAddress = addr;
    state.config.contractABI     = abi;
    document.getElementById('adminSavedAt').textContent = new Date().toLocaleString();
    document.getElementById('adminSuccessModal').classList.add('show');
  } else {
    showToast('Error saving configuration', 'error');
  }
}

function closeAdminSuccess() {
  document.getElementById('adminSuccessModal').classList.remove('show');
  closeAdminPanel();
  showToast('✓ Contract configuration active', 'success');
  updateContractBadge();
}

async function deleteAdminConfig() {
  if (!confirm('Delete contract address and ABI? This action cannot be undone.')) return;

  if (window.electronAPI?.configDeleteContract) {
    await window.electronAPI.configDeleteContract();
  } else {
    localStorage.removeItem('ft_contractAddress');
    localStorage.removeItem('ft_contractABI');
  }

  state.config.contractAddress = '';
  state.config.contractABI     = '';
  document.getElementById('adminContractAddr').value = '';
  document.getElementById('adminABI').value = '';
  closeAdminPanel();
  showToast('Contract and ABI deleted', 'info');
  updateContractBadge();
}

function updateContractBadge() {
  const badge = document.getElementById('contractBadge');
  if (!badge) return;
  if (state.config.contractAddress) {
    badge.classList.add('show');
    badge.textContent = '⚙ Contract: ' + shortAddr(state.config.contractAddress);
  } else {
    badge.classList.remove('show');
  }
}

// ════════════════════════════════════════════════════
//  SUPPORT BUTTON
// ════════════════════════════════════════════════════
function openSupport() {
  const url = 'https://t.me/Sell_USDTz';
  if (window.electronAPI?.openExternal) {
    window.electronAPI.openExternal(url);
  } else {
    window.open(url, '_blank');
  }
}

// ════════════════════════════════════════════════════
//  INIT
// ════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', async () => {
  window.setLang('en');
  refreshHints();
  fetchCoinData();
  setInterval(fetchCoinData, 60000);

  document.getElementById('noFlashMsg').innerHTML = window.t('noFlashMsg');

  // Load persistent config
  if (window.electronAPI?.configRead) {
    const cfg = await window.electronAPI.configRead();
    if (cfg) {
      state.config.contractAddress = cfg.contractAddress || '';
      state.config.contractABI     = cfg.contractABI || '';
    }
  } else {
    // Fallback localStorage (non-Electron)
    state.config.contractAddress = localStorage.getItem('ft_contractAddress') || '';
    state.config.contractABI     = localStorage.getItem('ft_contractABI') || '';
  }

  updateContractBadge();

  // Close admin on overlay click
  document.getElementById('adminPanel').addEventListener('click', e => {
    if (e.target === document.getElementById('adminPanel')) closeAdminPanel();
  });

  document.getElementById('qrModal').addEventListener('click', e => {
    if (e.target === document.getElementById('qrModal')) closeQRModal();
  });
});
