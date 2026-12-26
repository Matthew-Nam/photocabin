// PhotoCabin v6 — 촬영 8장 → 사진 4장 선택 → 배경 → 말씀 → 한/영 → 보정 → 완성
const screens = {
  capture: document.getElementById('captureScreen'),
  select: document.getElementById('selectScreen'),
  bg: document.getElementById('bgScreen'),
  verse: document.getElementById('verseScreen'),
  lang: document.getElementById('langScreen'),
  filter: document.getElementById('filterScreen'),
  save: document.getElementById('saveScreen')
};

const video = document.getElementById('video');
const cameraBtn = document.getElementById('cameraBtn');
const cameraMessage = document.getElementById('cameraMessage');
const captureBtn = document.getElementById('captureBtn');
const captureHelp = document.getElementById('captureHelp');
const shotCounter = document.getElementById('shotCounter');
const countdownEl = document.getElementById('countdown');
const flashEl = document.getElementById('flash');

const photoGrid = document.getElementById('photoGrid');
const selectionCount = document.getElementById('selectionCount');
const retakeBtn = document.getElementById('retakeBtn');
const toFramesBtn = document.getElementById('toFramesBtn');

const bgGrid = document.getElementById('bgGrid');
const backToPhotosBtn = document.getElementById('backToPhotosBtn');
const toVerseBtn = document.getElementById('toVerseBtn');

const versePreview = document.getElementById('versePreview');
const verseList = document.getElementById('verseList');
const backToBgBtn = document.getElementById('backToBgBtn');
const toLangBtn = document.getElementById('toLangBtn');

const langGrid = document.getElementById('langGrid');
const backToVerseBtn = document.getElementById('backToVerseBtn');
const toFilterBtn = document.getElementById('toFilterBtn');

const filterGrid = document.getElementById('filterGrid');
const noFilterBtn = document.getElementById('noFilterBtn');
const strengthRow = document.getElementById('strengthRow');
const strengthRange = document.getElementById('strengthRange');
const strengthValue = document.getElementById('strengthValue');
const backToLangBtn = document.getElementById('backToLangBtn');
const toSaveBtn = document.getElementById('toSaveBtn');

const resultCanvas = document.getElementById('resultCanvas');
const printStatus = document.getElementById('printStatus');
const downloadBtn = document.getElementById('downloadBtn');
const restartBtn = document.getElementById('restartBtn');

const TOTAL_SHOTS = 8;
const PICK_COUNT = 4;
const COUNTDOWN_SECONDS = 5;

// 갤럭시탭 APK 안에서 실행 중이면 네이티브 브리지가 있다 (자동 저장·자동 인쇄). 웹판에서는 null.
const NATIVE = typeof window.PhotoCabinNative !== 'undefined' ? window.PhotoCabinNative : null;

function nativeJSON(fn, ...args) {
  try { return JSON.parse(NATIVE[fn](...args) || '{}'); } catch (_) { return {}; }
}

// 새 프레임 자산 (배경, 말씀, 레이아웃, 글꼴). 앱 시작 때 미리 불러 둔다.
const ASSET_BASE = 'frames-v6/';
const LANG_LABEL = { ko: '한글', en: 'English' };
const NO_FILTER = 'none';            // '보정 없음' 선택값
const PHOTO_NO_KEY = 'photocabin.photoNo';

let stream = null;
let shots = [];
let selectedShotIndexes = [];
let finalBlob = null;
let captureBusy = false;

// 프레임 선택 상태: 기본값은 모두 "선택 안 됨" — 손님이 직접 고른다.
let selectedBg = null;
let selectedVerse = null;
let selectedLang = null;
let filterStrength = 1;        // 보정 강도 (0~1.5, 슬라이더)
let selectedFilter = null;    // 'clear' | 'warm' | 'soft' | 'polaroid' | 'none'
let shotTime = null;          // 마지막 사진을 찍은 시각 → 필름 정보 띠에 표시
let photoNo = null;           // 이번 손님의 사진 번호 (보정 단계에 들어갈 때 1회 발급)
let chosenImages = null;      // 고른 사진 4장의 Image (배경 단계에 들어갈 때 한 번만 디코드)
let allImages = null;         // 찍은 8장 전부 (8컷 판용)

let assets = null;            // { layout, verses, backgrounds, event }
const bgImages = [];
const bgOverlays = [];      // 8컷 판: 사진 칸이 뚫린 장식 그림 (사진 위에 얹음)
const workCanvas = document.createElement('canvas'); // 썸네일 합성용 원본 크기 캔버스 1개를 재사용

function showScreen(name) {
  Object.entries(screens).forEach(([key, el]) => el.classList.toggle('active', key === name));
  window.scrollTo(0, 0);
}

async function enableCamera() {
  cameraBtn.disabled = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('이 브라우저에서는 카메라를 사용할 수 없습니다. 갤럭시탭의 Chrome에서 HTTPS 주소로 열어주세요.');
    }

    stopCamera();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'user' },
        width: { ideal: 1920 },
        height: { ideal: 1440 }
      }
    });

    video.srcObject = stream;
    await video.play();
    screens.capture.classList.add('live');
    cameraMessage.classList.add('hidden');
    captureBtn.disabled = false;
    updateCaptureUI();

    // Installed PWA에서 지원되는 경우 세로 방향을 요청합니다.
    try {
      if (screen.orientation?.lock) await screen.orientation.lock('portrait');
    } catch (_) {}
  } catch (error) {
    cameraMessage.querySelector('strong').textContent = '카메라를 열 수 없습니다';
    cameraMessage.querySelector('span').textContent = error.message || '카메라 권한을 확인해주세요.';
    cameraMessage.classList.remove('hidden');
    captureBtn.disabled = true;
    cameraBtn.disabled = false;
  }
}

function stopCamera() {
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
    stream = null;
  }
  video.srcObject = null;
  screens.capture.classList.remove('live');
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function runCountdown(seconds = COUNTDOWN_SECONDS) {
  countdownEl.classList.remove('hidden');
  for (let n = seconds; n >= 1; n -= 1) {
    countdownEl.textContent = String(n);
    if (navigator.vibrate) navigator.vibrate(20);
    await sleep(1000);
  }
  countdownEl.classList.add('hidden');
}

function fireFlash() {
  flashEl.classList.remove('fire');
  void flashEl.offsetWidth;
  flashEl.classList.add('fire');
}

function capturePortrait34() {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) throw new Error('카메라 영상이 아직 준비되지 않았습니다.');

  // Captured source is always portrait 3:4 (900x1200).
  const outW = 900;
  const outH = 1200;
  const targetRatio = outW / outH;

  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;
  const sourceRatio = vw / vh;

  if (sourceRatio > targetRatio) {
    sw = vh * targetRatio;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / targetRatio;
    sy = (vh - sh) / 2;
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const cctx = canvas.getContext('2d');

  // Save the same mirrored orientation shown in the selfie preview.
  cctx.translate(outW, 0);
  cctx.scale(-1, 1);
  cctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
  return canvas.toDataURL('image/jpeg', 0.95);
}

async function captureOne() {
  if (captureBusy || !stream || shots.length >= TOTAL_SHOTS) return;
  captureBusy = true;
  captureBtn.disabled = true;
  captureHelp.textContent = `${shots.length + 1}번째 사진 · 5초 뒤 촬영`;

  try {
    await runCountdown();
    shots.push(capturePortrait34());
    shotTime = Date.now();
    fireFlash();
    updateCaptureUI();

    if (shots.length === TOTAL_SHOTS) {
      captureHelp.textContent = '8장 촬영 완료';
      await sleep(450);
      stopCamera();
      renderPhotoChoices();
      showScreen('select');
    } else {
      captureHelp.textContent = '촬영 버튼을 눌러 다음 사진을 찍으세요.';
    }
  } catch (error) {
    alert(error.message || '촬영 중 오류가 발생했습니다.');
  } finally {
    captureBusy = false;
    if (shots.length < TOTAL_SHOTS && stream) captureBtn.disabled = false;
  }
}

function updateCaptureUI() {
  shotCounter.textContent = `${shots.length} / ${TOTAL_SHOTS}`;
  if (shots.length === 0) captureHelp.textContent = '버튼을 누르면 5초 뒤 촬영됩니다.';
}

function renderPhotoChoices() {
  photoGrid.innerHTML = '';
  shots.forEach((src, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'photo-choice';
    button.setAttribute('aria-label', `${index + 1}번째 사진 선택`);

    const img = document.createElement('img');
    img.src = src;
    img.alt = `${index + 1}번째 촬영 사진`;
    button.appendChild(img);

    button.addEventListener('click', () => togglePhoto(index));
    photoGrid.appendChild(button);
  });
  updatePhotoSelectionUI();
}

function togglePhoto(index) {
  const existing = selectedShotIndexes.indexOf(index);
  if (existing >= 0) {
    selectedShotIndexes.splice(existing, 1);
  } else if (selectedShotIndexes.length < PICK_COUNT) {
    selectedShotIndexes.push(index);
  }
  updatePhotoSelectionUI();
}

function updatePhotoSelectionUI() {
  const buttons = [...photoGrid.querySelectorAll('.photo-choice')];
  buttons.forEach((button, index) => {
    const order = selectedShotIndexes.indexOf(index);
    button.classList.toggle('selected', order >= 0);
    button.querySelector('.order-badge')?.remove();
    if (order >= 0) {
      const badge = document.createElement('div');
      badge.className = 'order-badge';
      badge.textContent = String(order + 1);
      button.appendChild(badge);
    }
  });

  selectionCount.textContent = `${selectedShotIndexes.length} / ${PICK_COUNT}`;
  toFramesBtn.disabled = selectedShotIndexes.length !== PICK_COUNT;
}
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`이미지를 불러올 수 없습니다: ${src}`));
    img.src = src;
  });
}

function imageFromDataURL(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

// ---------------- 새 프레임 자산 ----------------

const assetsReady = (async () => {
  const getJSON = async path => {
    const res = await fetch(ASSET_BASE + path);
    if (!res.ok) throw new Error(`${path} 를 불러올 수 없습니다 (${res.status})`);
    return res.json();
  };
  const [layout, verseData, backgrounds, event] = await Promise.all([
    getJSON('layout.json'), getJSON('verses.json'), getJSON('backgrounds.json'), getJSON('event.json')
  ]);
  try {
    await PCFrame.loadFonts(ASSET_BASE + 'fonts/');
  } catch (_) {
    // 글꼴을 못 읽어도 기본 글꼴로 계속 동작
  }
  event.albumUrlDefault = event.albumUrl || '';
  assets = { layout, verses: verseData.verses, backgrounds, event };
  applyNativeConfig();
  return assets;
})();

// 관리자 화면에서 바꾼 앨범 링크 등을 반영 (앱으로 돌아올 때 네이티브가 다시 부름)
function applyNativeConfig() {
  if (!NATIVE || !assets) return;
  const cfg = nativeJSON('getConfig');
  if (typeof cfg.albumUrl === 'string' && cfg.albumUrl.trim()) assets.event.albumUrl = cfg.albumUrl.trim();
  else if (cfg.albumUrl === '') assets.event.albumUrl = assets.event.albumUrlDefault || '';
}
window.__applyNativeConfig = applyNativeConfig;
// 관리자 화면의 "사진 번호 초기화"
window.__resetPhotoNo = () => { try { localStorage.removeItem(PHOTO_NO_KEY); } catch (_) { /* 무시 */ } };

// 프레임 이미지(frames/*.jpg): 바탕·사진 테두리·제목·필름 정보 띠·말씀 패널이 그려진 고정 부분
async function getBgImage(index) {
  const b = assets.backgrounds[index];
  if (!bgImages[index]) bgImages[index] = await loadImage(ASSET_BASE + b.frame);
  if (b.overlay && !bgOverlays[index]) bgOverlays[index] = await loadImage(ASSET_BASE + b.overlay);
  return bgImages[index];
}

/** 원본 크기로 합성한 뒤 썸네일 캔버스에 축소해 그린다 (dataURL 을 만들지 않아 메모리를 아낌). */
function isGrid(bgIndex) {
  const b = bgIndex === null || bgIndex === undefined ? null : assets.backgrounds[bgIndex];
  return !!b && b.theme === 'grid8';
}

/** 8컷 판은 찍은 8장 전부(찍은 순서), 나머지는 고른 4장 */
function photosFor(bgIndex) { return isGrid(bgIndex) ? allImages : chosenImages; }

function baseOptions(bgIndex) {
  const b = assets.backgrounds[bgIndex];
  return {
    layout: assets.layout, photos: photosFor(bgIndex), frameImage: bgImages[bgIndex], overlayImage: bgOverlays[bgIndex],
    accent: b.accent, theme: b.theme, bgInfo: b, event: assets.event, photoNo,
    dateStyle: dateStyleFor(null, bgIndex), shotTime
  };
}

function composeInto(target, opts) {
  const ctx = workCanvas.getContext('2d');
  PCFrame.compose(ctx, opts);
  const t = target.getContext('2d');
  t.imageSmoothingQuality = 'high';
  t.drawImage(workCanvas, 0, 0, target.width, target.height);
}

function makeThumbCanvas(w = 400) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = Math.round(w * 1776 / 1200);
  return c;
}

// ---------------- STEP 3: 배경 ----------------

async function renderBgChoices() {
  bgGrid.innerHTML = '';
  for (let i = 0; i < assets.backgrounds.length; i += 1) {
    const b = assets.backgrounds[i];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'frame-choice bg-choice';
    button.setAttribute('aria-label', `배경 ${b.name} 선택`);
    const thumb = makeThumbCanvas(360);
    button.appendChild(thumb);
    const label = document.createElement('div');
    label.className = 'choice-label';
    label.textContent = b.name;
    button.appendChild(label);
    button.addEventListener('click', () => { selectedBg = i; updateBgSelectionUI(); });
    bgGrid.appendChild(button);
    try {
      await getBgImage(i);
      composeInto(thumb, { ...baseOptions(i), verse: null });
    } catch (error) {
      button.disabled = true;
      label.textContent = `${b.name} (불러오기 실패)`;
    }
  }
  updateBgSelectionUI();
}

function updateBgSelectionUI() {
  [...bgGrid.children].forEach((el, i) => el.classList.toggle('selected', i === selectedBg));
  toVerseBtn.disabled = selectedBg === null;
}

// ---------------- STEP 4: 말씀 ----------------

function renderVerseChoices() {
  verseList.innerHTML = '';
  assets.verses.forEach((v, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'verse-choice';
    button.innerHTML = '<span class="verse-ko"></span><span class="verse-ref"></span><span class="verse-en"></span>';
    button.querySelector('.verse-ko').textContent = v.ko.text;
    button.querySelector('.verse-ref').textContent = v.ko.ref;
    button.querySelector('.verse-en').textContent = `${v.en.text} — ${v.en.ref}`;
    button.addEventListener('click', () => { selectedVerse = i; updateVerseSelectionUI(); });
    verseList.appendChild(button);
  });
  updateVerseSelectionUI();
}

function updateVerseSelectionUI() {
  [...verseList.children].forEach((el, i) => el.classList.toggle('selected', i === selectedVerse));
  toLangBtn.disabled = selectedVerse === null;
  PCFrame.compose(versePreview.getContext('2d'), {
    ...baseOptions(selectedBg),
    verse: selectedVerse === null ? null : assets.verses[selectedVerse],
    lang: 'ko'
  });
}

// ---------------- STEP 5: 한글 / 영문 ----------------

function renderLangChoices() {
  langGrid.innerHTML = '';
  ['ko', 'en'].forEach(lang => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'frame-choice lang-choice';
    const thumb = makeThumbCanvas(600);
    button.appendChild(thumb);
    const label = document.createElement('div');
    label.className = 'choice-label';
    label.textContent = LANG_LABEL[lang];
    button.appendChild(label);
    button.addEventListener('click', () => { selectedLang = lang; updateLangSelectionUI(); });
    langGrid.appendChild(button);
    composeInto(thumb, { ...baseOptions(selectedBg), verse: assets.verses[selectedVerse], lang });
  });
  updateLangSelectionUI();
}

function updateLangSelectionUI() {
  [...langGrid.children].forEach((el, i) => el.classList.toggle('selected', ['ko', 'en'][i] === selectedLang));
  toFilterBtn.disabled = selectedLang === null;
}

// ---------------- STEP 6: 보정 ----------------

function issuePhotoNo() {
  if (photoNo !== null) return photoNo;
  let n = 0;
  try { n = parseInt(localStorage.getItem(PHOTO_NO_KEY) || '0', 10) || 0; } catch (_) { /* 저장소 사용 불가 */ }
  photoNo = n + 1;
  try { localStorage.setItem(PHOTO_NO_KEY, String(photoNo)); } catch (_) { /* 계속 진행 */ }
  return photoNo;
}

// 날짜(4번째 사진 우측 하단): 폴라로이드 판은 항상, 그 외 판은 폴라로이드 보정일 때 주황 디지털 숫자.
// 그 외: 손그림 판은 필기체 숫자, 필름 판은 정보 띠에 날짜가 있으므로 사진 위에는 넣지 않음.
function dateStyleFor(filterId, bgIndex = selectedBg) {
  const b = bgIndex === null || bgIndex === undefined ? null : assets.backgrounds[bgIndex];
  if (filterId === 'polaroid' || (b && b.theme === 'polaroid')) return 'digital';
  if (b && b.theme === 'film') return null;
  return 'script';
}

// 보정 카드: 프레임 전체를 줄이면 사진이 작아 차이가 안 보이므로, 고른 사진 1장을 크게 보여 준다.
function currentPreset(id) {
  return id === NO_FILTER || id === null ? null : PCFilters.scaled(PCFilters.PRESETS[id], filterStrength);
}

function renderFilterChoices() {
  filterGrid.innerHTML = '';
  PCFilters.ORDER.forEach(id => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'frame-choice filter-choice';
    const thumb = document.createElement('canvas');
    button.appendChild(thumb);
    const label = document.createElement('div');
    label.className = 'choice-label';
    label.textContent = PCFilters.PRESETS[id].name;
    button.appendChild(label);
    button.addEventListener('click', () => { selectedFilter = id; updateFilterSelectionUI(); });
    filterGrid.appendChild(button);
  });
  drawFilterThumbs();
  updateFilterSelectionUI();
}

function drawFilterThumbs() {
  const img = chosenImages && chosenImages[0];
  if (!img) return;
  PCFilters.ORDER.forEach((id, i) => {
    const target = filterGrid.children[i] && filterGrid.children[i].querySelector('canvas');
    if (!target) return;
    const c = PCFilters.filteredCopy(img, currentPreset(id), 480);
    target.width = c.width; target.height = c.height;
    target.getContext('2d').drawImage(c, 0, 0);
  });
}

let strengthTimer = null;
function setStrength(pct) {
  filterStrength = Math.max(0, Math.min(150, pct)) / 100;
  strengthRange.value = String(Math.round(filterStrength * 100));
  strengthValue.textContent = `${Math.round(filterStrength * 100)}%`;
}

function updateFilterSelectionUI() {
  [...filterGrid.children].forEach((el, i) => el.classList.toggle('selected', PCFilters.ORDER[i] === selectedFilter));
  noFilterBtn.classList.toggle('selected', selectedFilter === NO_FILTER);
  strengthRange.disabled = selectedFilter === NO_FILTER;
  strengthRow.classList.toggle('disabled', selectedFilter === NO_FILTER);
  toSaveBtn.disabled = selectedFilter === null;
}

// ---------------- STEP 6: 완성 ----------------

async function composeResult() {
  if (selectedShotIndexes.length !== PICK_COUNT || selectedBg === null || selectedFilter === null) return;
  if (!isGrid(selectedBg) && (selectedVerse === null || selectedLang === null)) return;
  await getBgImage(selectedBg);
  const preset = currentPreset(selectedFilter);
  const photos = photosFor(selectedBg).map(img => PCFilters.filteredCopy(img, preset)); // 원본 해상도로 1회만
  PCFrame.compose(resultCanvas.getContext('2d'), {
    ...baseOptions(selectedBg), photos,
    verse: assets.verses[selectedVerse], lang: selectedLang, dateStyle: dateStyleFor(selectedFilter)
  });
  finalBlob = await new Promise(resolve => resultCanvas.toBlob(resolve, 'image/jpeg', 0.97));
  downloadBtn.disabled = !finalBlob;
}

// 공유 앨범에서 손님이 자기 사진을 찾을 수 있도록 파일 이름에 인쇄된 번호를 넣는다 (예: SweetFestival_0012.jpg)
function resultFileName() {
  const ev = (assets && assets.event) || {};
  const no = photoNo === null ? Date.now() : String(photoNo).padStart(ev.numberDigits || 4, '0');
  return `${ev.filePrefix || 'PhotoCabin'}_${no}.jpg`;
}

function downloadResult() {
  if (!finalBlob) return;
  const url = URL.createObjectURL(finalBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = resultFileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
// ---------------- 앱(APK): 완성 화면에서 자동 저장·자동 인쇄 ----------------
let statusTimer = null;
let returnTimer = null;

function clearSaveTimers() {
  clearInterval(statusTimer); statusTimer = null;
  clearTimeout(returnTimer); returnTimer = null;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

function showPrintStatus(text, warn) {
  printStatus.hidden = false;
  printStatus.textContent = text;
  printStatus.classList.toggle('warn', !!warn);
}

async function submitToNative() {
  downloadBtn.hidden = true;
  showPrintStatus('사진을 저장하고 있어요…');
  const res = nativeJSON('submitResult', await blobToBase64(finalBlob), resultFileName());
  if (res.printing) showPrintStatus('인쇄를 시작했어요. 약 1분 뒤 프린터에서 사진을 받아 가세요.');
  else if (res.saved) showPrintStatus('사진을 저장했어요.');
  else showPrintStatus(res.message || '저장하지 못했어요. 직원에게 알려 주세요.', true);
  // 프린터 상태를 짧게 보여 주고, 일정 시간 뒤 다음 손님을 위해 처음 화면으로
  statusTimer = setInterval(() => {
    const st = nativeJSON('getStatus');
    if (st.problem) showPrintStatus(`${st.message || '프린터 확인이 필요해요'} — 직원에게 알려 주세요.`, true);
  }, 2000);
  const sec = Number(nativeJSON('getConfig').autoReturnSec) || 40;
  returnTimer = setTimeout(() => { if (screens.save.classList.contains('active')) startOver(); }, sec * 1000);
}

async function startOver() {
  clearSaveTimers();
  printStatus.hidden = true;
  downloadBtn.hidden = !!NATIVE;
  stopCamera();
  shots = [];
  shotTime = null;
  selectedShotIndexes = [];
  selectedBg = null;
  selectedVerse = null;
  selectedLang = null;
  selectedFilter = null;
  setStrength(100);
  photoNo = null;
  chosenImages = null;
  allImages = null;
  finalBlob = null;
  updateCaptureUI();
  showScreen('capture');
  cameraMessage.querySelector('strong').textContent = '전면 카메라를 시작해주세요';
  cameraMessage.querySelector('span').textContent = '화면의 큰 3:4 영역 그대로 촬영됩니다.';
  cameraMessage.classList.remove('hidden');
  cameraBtn.disabled = false;
  captureBtn.disabled = true;
}

cameraBtn.addEventListener('click', enableCamera);
captureBtn.addEventListener('click', captureOne);

retakeBtn.addEventListener('click', startOver);
toFramesBtn.addEventListener('click', async () => {
  if (selectedShotIndexes.length !== PICK_COUNT) return;
  toFramesBtn.disabled = true;
  try {
    await assetsReady;
    chosenImages = await Promise.all(selectedShotIndexes.map(i => imageFromDataURL(shots[i])));
    allImages = await Promise.all(shots.map(s => imageFromDataURL(s)));
    // 사진을 다시 고른 경우: 이전 배경/말씀/언어 선택은 유지하되 미리보기는 새 사진으로 다시 그림
    await renderBgChoices();
    showScreen('bg');
  } catch (error) {
    alert(error.message || '배경을 불러오지 못했습니다.');
  } finally {
    toFramesBtn.disabled = selectedShotIndexes.length !== PICK_COUNT;
  }
});

backToPhotosBtn.addEventListener('click', () => showScreen('select'));
toVerseBtn.addEventListener('click', async () => {
  if (selectedBg === null) return;
  await getBgImage(selectedBg);
  if (isGrid(selectedBg)) {   // 8컷 판에는 말씀이 없으므로 말씀·언어 단계를 건너뜀
    issuePhotoNo();
    renderFilterChoices();
    showScreen('filter');
    return;
  }
  renderVerseChoices();
  showScreen('verse');
});

backToBgBtn.addEventListener('click', () => showScreen('bg'));
toLangBtn.addEventListener('click', () => {
  if (selectedVerse === null) return;
  renderLangChoices();
  showScreen('lang');
});

backToVerseBtn.addEventListener('click', () => showScreen('verse'));
toFilterBtn.addEventListener('click', () => {
  if (selectedLang === null) return;
  issuePhotoNo();
  renderFilterChoices();
  showScreen('filter');
});

noFilterBtn.addEventListener('click', () => { selectedFilter = NO_FILTER; updateFilterSelectionUI(); });
strengthRange.addEventListener('input', () => {
  setStrength(Number(strengthRange.value));
  clearTimeout(strengthTimer);
  strengthTimer = setTimeout(drawFilterThumbs, 60);   // 끄는 동안 미리보기 따라 바뀜
});
backToLangBtn.addEventListener('click', () => showScreen(isGrid(selectedBg) ? 'bg' : 'lang'));
toSaveBtn.addEventListener('click', async () => {
  if (selectedFilter === null) return;
  toSaveBtn.disabled = true;
  try {
    await composeResult();
    showScreen('save');
    if (NATIVE) await submitToNative();
  } catch (error) {
    alert(error.message || '결과 이미지를 만들지 못했습니다.');
  } finally {
    toSaveBtn.disabled = false;
  }
});

downloadBtn.addEventListener('click', downloadResult);
restartBtn.addEventListener('click', startOver);

// 앱(APK)에서는 파일이 앱 안에 들어 있으므로 서비스워커를 쓰지 않는다
if (!NATIVE && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

if (NATIVE) {
  downloadBtn.hidden = true;
  document.querySelector('#saveScreen .page-header p').textContent = '사진이 저장되고 자동으로 인쇄됩니다.';
}
updateCaptureUI();
showScreen('capture');
