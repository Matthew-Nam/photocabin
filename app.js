const screens = {
  capture: document.getElementById('captureScreen'),
  select: document.getElementById('selectScreen'),
  frame: document.getElementById('frameScreen'),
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

const frameGrid = document.getElementById('frameGrid');
const backToPhotosBtn = document.getElementById('backToPhotosBtn');
const toSaveBtn = document.getElementById('toSaveBtn');

const resultCanvas = document.getElementById('resultCanvas');
const downloadBtn = document.getElementById('downloadBtn');
const restartBtn = document.getElementById('restartBtn');
const ctx = resultCanvas.getContext('2d');

const TOTAL_SHOTS = 8;
const PICK_COUNT = 4;
const COUNTDOWN_SECONDS = 5;
const FRAME_SOURCES = [
  'frames/frame1.jpg',
  'frames/frame2.jpg',
  'frames/frame3.jpg',
  'frames/frame4.jpg'
];

let stream = null;
let shots = [];
let selectedShotIndexes = [];
let selectedFrameIndex = null;
let frameImages = new Array(FRAME_SOURCES.length).fill(null);
let finalBlob = null;
let captureBusy = false;

function showScreen(name) {
  Object.entries(screens).forEach(([key, el]) => el.classList.toggle('active', key === name));
  window.scrollTo(0, 0);
}

async function enableCamera() {
  cameraBtn.disabled = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('이 브라우저에서는 카메라를 사용할 수 없습니다. iPad Safari에서 HTTPS 주소로 열어주세요.');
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
    cameraMessage.classList.add('hidden');
    captureBtn.disabled = false;
    updateCaptureUI();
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

  // 모든 결과 사진은 가로:세로 = 3:4, 900x1200 픽셀.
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

  // 라이브 셀피 화면과 동일하게 좌우 반전해서 저장.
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
    fireFlash();
    updateCaptureUI();

    if (shots.length === TOTAL_SHOTS) {
      captureHelp.textContent = '8장 촬영 완료';
      await sleep(450);
      stopCamera();
      renderPhotoChoices();
      showScreen('select');
    } else {
      captureHelp.textContent = '다음 사진도 촬영 버튼을 눌러주세요.';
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
  if (shots.length === 0) captureHelp.textContent = '촬영 버튼을 누르면 5초 뒤 촬영됩니다.';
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

async function renderFrameChoices() {
  frameGrid.innerHTML = '';

  for (let index = 0; index < FRAME_SOURCES.length; index += 1) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'frame-choice';
    button.setAttribute('aria-label', `배경 ${index + 1} 선택`);

    try {
      if (!frameImages[index]) frameImages[index] = await loadImage(`${FRAME_SOURCES[index]}?v=2`);
      const img = document.createElement('img');
      img.src = frameImages[index].src;
      img.alt = `배경 ${index + 1}`;
      button.appendChild(img);
    } catch (error) {
      const msg = document.createElement('div');
      msg.className = 'frame-error';
      msg.textContent = `frame${index + 1}.jpg 파일을 확인해주세요.`;
      button.appendChild(msg);
      button.disabled = true;
    }

    const label = document.createElement('div');
    label.className = 'frame-label';
    label.textContent = `FRAME ${index + 1}`;
    button.appendChild(label);

    button.addEventListener('click', () => selectFrame(index));
    frameGrid.appendChild(button);
  }

  updateFrameSelectionUI();
}

function selectFrame(index) {
  if (!frameImages[index]) return;
  selectedFrameIndex = index;
  updateFrameSelectionUI();
}

function updateFrameSelectionUI() {
  [...frameGrid.querySelectorAll('.frame-choice')].forEach((button, index) => {
    button.classList.toggle('selected', index === selectedFrameIndex);
  });
  toSaveBtn.disabled = selectedFrameIndex === null;
}

function drawCover(context, image, x, y, w, h) {
  const imageW = image.naturalWidth || image.width;
  const imageH = image.naturalHeight || image.height;
  const imageRatio = imageW / imageH;
  const targetRatio = w / h;

  let sx = 0;
  let sy = 0;
  let sw = imageW;
  let sh = imageH;

  if (imageRatio > targetRatio) {
    sw = imageH * targetRatio;
    sx = (imageW - sw) / 2;
  } else {
    sh = imageW / targetRatio;
    sy = (imageH - sh) / 2;
  }

  context.drawImage(image, sx, sy, sw, sh, x, y, w, h);
}

function imageFromDataURL(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

async function composeResult() {
  if (selectedShotIndexes.length !== PICK_COUNT || selectedFrameIndex === null) return;

  const W = resultCanvas.width;
  const H = resultCanvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);

  // 선택한 프레임 이미지를 전체 1200x1800 배경으로 사용.
  drawCover(ctx, frameImages[selectedFrameIndex], 0, 0, W, H);

  // 4장의 세로 3:4 사진을 2x2로 배치.
  // 실제 프레임에 맞춰야 할 경우 이 숫자만 조절하면 됩니다.
  const marginX = 72;
  const gapX = 36;
  const gapY = 38;
  const slotW = (W - marginX * 2 - gapX) / 2;
  const slotH = slotW * 4 / 3;
  const gridH = slotH * 2 + gapY;
  const top = (H - gridH) / 2;
  const positions = [
    [marginX, top],
    [marginX + slotW + gapX, top],
    [marginX, top + slotH + gapY],
    [marginX + slotW + gapX, top + slotH + gapY]
  ];

  const chosenSources = selectedShotIndexes.map(index => shots[index]);
  const chosenImages = await Promise.all(chosenSources.map(imageFromDataURL));

  chosenImages.forEach((img, index) => {
    const [x, y] = positions[index];
    drawCover(ctx, img, x, y, slotW, slotH);
  });

  finalBlob = await new Promise(resolve => resultCanvas.toBlob(resolve, 'image/jpeg', 0.96));
  downloadBtn.disabled = !finalBlob;
}

function downloadResult() {
  if (!finalBlob) return;
  const url = URL.createObjectURL(finalBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PhotoCabin-${Date.now()}.jpg`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function startOver() {
  shots = [];
  selectedShotIndexes = [];
  selectedFrameIndex = null;
  finalBlob = null;
  updateCaptureUI();
  showScreen('capture');
  cameraMessage.querySelector('strong').textContent = '전면 카메라를 시작해주세요';
  cameraMessage.querySelector('span').textContent = '사진은 모두 세로 3:4 비율로 저장됩니다.';
  cameraMessage.classList.remove('hidden');
  cameraBtn.disabled = false;
  captureBtn.disabled = true;
}

cameraBtn.addEventListener('click', enableCamera);
captureBtn.addEventListener('click', captureOne);

retakeBtn.addEventListener('click', startOver);
toFramesBtn.addEventListener('click', async () => {
  if (selectedShotIndexes.length !== PICK_COUNT) return;
  await renderFrameChoices();
  showScreen('frame');
});

backToPhotosBtn.addEventListener('click', () => showScreen('select'));
toSaveBtn.addEventListener('click', async () => {
  if (selectedFrameIndex === null) return;
  toSaveBtn.disabled = true;
  try {
    await composeResult();
    showScreen('save');
  } catch (error) {
    alert(error.message || '결과 이미지를 만들지 못했습니다.');
  } finally {
    toSaveBtn.disabled = false;
  }
});

downloadBtn.addEventListener('click', downloadResult);
restartBtn.addEventListener('click', startOver);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

updateCaptureUI();
showScreen('capture');
