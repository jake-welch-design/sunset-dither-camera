const PALETTE = [
  { hex: "#020b1a", rgb: [2, 11, 26] },
  { hex: "#401d11", rgb: [64, 29, 17] },
  { hex: "#b45d40", rgb: [180, 93, 64] },
  { hex: "#dd723c", rgb: [221, 114, 60] },
  { hex: "#ff9641", rgb: [255, 150, 65] },
  { hex: "#dcb697", rgb: [220, 182, 151] },
  { hex: "#9ba5ae", rgb: [155, 165, 174] },
  { hex: "#3e5879", rgb: [62, 88, 121] }
];

let video;
let ditheredImage;
let showDithered = true;
let pixelSize = 1;
let flashAlpha = 0;
let currentPixelDensity = 1;
let cameraFacingMode = 'user';
let availableCameras = [];
let currentCameraIndex = 0;
let isMobile = false;

function setup() {
  isMobile = window.innerWidth <= 600;
  if (isMobile) {
    const canvasWidth = window.innerWidth;
    const canvasHeight = (canvasWidth / 600) * 800; 
    createCanvas(canvasWidth, canvasHeight);
  } else {
    createCanvas(600, 800);
  }
  
  noSmooth();
  
  const container = document.querySelector('body');
  const canvases = document.querySelectorAll('canvas');
  const canvas = canvases[canvases.length - 1];
  
  if (isMobile) {
    canvas.style.margin = 'auto';
    canvas.style.display = 'block';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.justifyContent = 'center';
    container.style.alignItems = 'center';
    container.style.height = '100vh';
  } else {
    canvas.style.margin = 'auto';
    canvas.style.display = 'block';
    container.style.display = 'flex';
    container.style.justifyContent = 'center';
    container.style.alignItems = 'center';
    container.style.height = '100vh';
    container.style.paddingTop = '100px';
    container.style.paddingBottom = '100px';
    container.style.boxSizing = 'border-box';
  }
  
  if (isMobile) {
    initializeCamerasWithEnumeration();
  } else {
    video = createCapture(VIDEO);
    video.hide();
  }
  
  const shutterButton = document.getElementById('shutter-button');
  shutterButton.addEventListener('click', captureImage);
  
  const flipButton = document.getElementById('flip-button');
  flipButton.addEventListener('click', flipCamera);
}

async function captureImage() {
  flashAlpha = 255;
  
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  const filename = `${year}-${month}-${day}_img${hours}${minutes}${seconds}.png`;
  
  // On mobile, try to use Web Share API for easy save to camera roll
  if (isMobile && navigator.canShare) {
    try {
      const canvas = document.querySelector('canvas');
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      const file = new File([blob], filename, { type: 'image/png' });
      
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Sunset Dither Photo'
        });
        return;
      }
    } catch (err) {
      // User cancelled share or share failed, fall back to download
      if (err.name !== 'AbortError') {
        console.log('Share failed, falling back to download:', err);
      }
    }
  }
  
  // Fallback: standard download
  saveCanvas(filename.replace('.png', ''), 'png');
}

async function initializeCamerasWithEnumeration() {
  try {
    // Request camera permission first to get full device labels
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    stream.getTracks().forEach(track => track.stop());
    
    // Now enumerate all video devices
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoDevices = devices.filter(device => device.kind === 'videoinput');
    
    // Separate front and back cameras
    const backCameras = videoDevices.filter(d => 
      d.label.toLowerCase().includes('back') || 
      d.label.toLowerCase().includes('rear') ||
      d.label.toLowerCase().includes('environment')
    );
    const frontCameras = videoDevices.filter(d => 
      d.label.toLowerCase().includes('front') || 
      d.label.toLowerCase().includes('user') ||
      d.label.toLowerCase().includes('facetime')
    );
    
    // Default to back cameras, use all if we can't distinguish
    if (cameraFacingMode === 'environment' || cameraFacingMode === 'user') {
      availableCameras = cameraFacingMode === 'environment' ? backCameras : frontCameras;
      if (availableCameras.length === 0) {
        availableCameras = videoDevices;
      }
    }
    
    // Store all cameras for flip functionality
    window.allVideoDevices = videoDevices;
    window.backCameras = backCameras;
    window.frontCameras = frontCameras;
    
    // Build lens selector UI
    buildLensSelector();
    
    // Start with the first available camera
    if (availableCameras.length > 0) {
      switchToCamera(0);
    } else {
      // Fallback to basic capture
      video = createCapture({
        audio: false,
        video: { facingMode: cameraFacingMode }
      });
      video.hide();
    }
  } catch (err) {
    console.error('Error enumerating cameras:', err);
    // Fallback to basic capture
    video = createCapture({
      audio: false,
      video: { facingMode: cameraFacingMode }
    });
    video.hide();
  }
}

function buildLensSelector() {
  const container = document.getElementById('lens-selector');
  container.innerHTML = '';
  
  // Only show selector for back cameras with multiple lenses
  if (cameraFacingMode !== 'environment' || availableCameras.length <= 1) {
    container.style.display = 'none';
    return;
  }
  
  // Identify cameras by type
  let ultraWide = null;
  let wide = null;
  let telephoto = null;
  
  availableCameras.forEach((camera, index) => {
    const label = camera.label.toLowerCase();
    if (label.includes('ultra') || label.includes('0.5')) {
      ultraWide = { camera, index };
    } else if (label.includes('telephoto') || label.includes('3x') || label.includes('zoom')) {
      telephoto = { camera, index };
    } else if (label.includes('wide') || label.includes('back')) {
      wide = { camera, index };
    }
  });
  
  // Fallback: assume order is Ultra Wide, Wide, Telephoto
  if (!ultraWide && !wide && !telephoto && availableCameras.length >= 2) {
    if (availableCameras.length === 3) {
      ultraWide = { camera: availableCameras[0], index: 0 };
      wide = { camera: availableCameras[1], index: 1 };
      telephoto = { camera: availableCameras[2], index: 2 };
    } else if (availableCameras.length === 2) {
      wide = { camera: availableCameras[0], index: 0 };
      telephoto = { camera: availableCameras[1], index: 1 };
    }
  }
  
  // Build exactly 3 buttons: 0.5×, 1×, 3×
  const lensOptions = [
    { label: '0.5×', data: ultraWide },
    { label: '1×', data: wide },
    { label: '3×', data: telephoto }
  ];
  
  // Only show if we have at least 2 identified lenses
  const availableLenses = lensOptions.filter(l => l.data !== null);
  if (availableLenses.length <= 1) {
    container.style.display = 'none';
    return;
  }
  
  container.style.display = 'flex';
  
  lensOptions.forEach(lens => {
    const btn = document.createElement('button');
    btn.className = 'lens-btn';
    if (lens.data && lens.data.index === currentCameraIndex) {
      btn.classList.add('active');
    }
    if (!lens.data) {
      btn.classList.add('disabled');
    }
    btn.textContent = lens.label;
    
    if (lens.data) {
      btn.addEventListener('click', () => switchToCamera(lens.data.index));
    }
    
    container.appendChild(btn);
  });
}

function switchToCamera(index) {
  if (index < 0 || index >= availableCameras.length) return;
  
  currentCameraIndex = index;
  const camera = availableCameras[index];
  
  // Stop current video stream
  if (video && video.elt && video.elt.srcObject) {
    video.elt.srcObject.getTracks().forEach(track => track.stop());
    video.remove();
  }
  
  // Start new camera with specific device ID
  video = createCapture({
    audio: false,
    video: {
      deviceId: { exact: camera.deviceId }
    }
  });
  video.hide();
  
  // Update button states
  const buttons = document.querySelectorAll('.lens-btn');
  buttons.forEach((btn, i) => {
    btn.classList.toggle('active', i === index);
  });
}

function flipCamera() {
  if (cameraFacingMode === 'user') {
    cameraFacingMode = 'environment';
    availableCameras = window.backCameras || [];
  } else {
    cameraFacingMode = 'user';
    availableCameras = window.frontCameras || [];
  }
  
  // Fallback if no categorized cameras
  if (availableCameras.length === 0) {
    availableCameras = window.allVideoDevices || [];
  }
  
  currentCameraIndex = 0;
  
  if (video && video.elt && video.elt.srcObject) {
    video.elt.srcObject.getTracks().forEach(track => track.stop());
  }
  video.remove();
  
  // Rebuild lens selector for new facing mode
  buildLensSelector();
  
  if (availableCameras.length > 0) {
    switchToCamera(0);
  } else {
    video = createCapture({
      audio: false,
      video: {
        facingMode: {
          exact: cameraFacingMode
        }
      }
    });
    video.hide();
  }
}

function draw() {
  background(0);
  
  if (!video || !video.elt || !video.elt.readyState || video.elt.readyState !== 4) {
    return;
  }
  
  const canvasAspect = width / height;
  const videoAspect = video.width / video.height;
  
  let drawWidth = width;
  let drawHeight = height;
  let drawX = 0;
  let drawY = 0;
  
  if (videoAspect > canvasAspect) {
    drawWidth = height * videoAspect;
    drawX = -(drawWidth - width) / 2;
  } else {
    drawHeight = width / videoAspect;
    drawY = -(drawHeight - height) / 2;
  }
  
  if (cameraFacingMode === 'user') {
    push();
    translate(width, 0);
    scale(-1, 1);
    if (showDithered) {
      ditheredImage = applyFloydSteinbergDither();
      image(ditheredImage, drawX, drawY, drawWidth, drawHeight);
    } else {
      image(video, drawX, drawY, drawWidth, drawHeight);
    }
    pop();
  } else {
    if (showDithered) {
      ditheredImage = applyFloydSteinbergDither();
      image(ditheredImage, drawX, drawY, drawWidth, drawHeight);
    } else {
      image(video, drawX, drawY, drawWidth, drawHeight);
    }
  }
  
  if (flashAlpha > 0) {
    fill(220, 182, 151, flashAlpha);
    rect(0, 0, width, height);
    flashAlpha *= 0.5; 
  }
}
function findClosestColor(r, g, b) {
  let closestColor = PALETTE[0];
  let closestDistance = Infinity;
  
  for (let color of PALETTE) {
    const [cr, cg, cb] = color.rgb;
    const distance = Math.pow(r - cr, 2) + Math.pow(g - cg, 2) + Math.pow(b - cb, 2);
    
    if (distance < closestDistance) {
      closestDistance = distance;
      closestColor = color;
    }
  }
  
  return closestColor;
}

function applyFloydSteinbergDither() {
  const scaleFactor = currentPixelDensity;
  const w = Math.floor(video.width * scaleFactor);
  const h = Math.floor(video.height * scaleFactor);
  
  const img = createImage(w, h);
  
  video.loadPixels();
  img.loadPixels();
  
  const srcPixels = video.pixels;
  const dstPixels = img.pixels;
  const videoW = video.width;
  const videoH = video.height;
  
  const error = Array(w * h * 4).fill(0);
  
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const pixelIndex = (y * w + x) * 4;
      
      const srcX = Math.floor((x / w) * videoW);
      const srcY = Math.floor((y / h) * videoH);
      const srcIdx = (srcY * videoW + srcX) * 4;
      
      let r = srcPixels[srcIdx] + error[pixelIndex];
      let g = srcPixels[srcIdx + 1] + error[pixelIndex + 1];
      let b = srcPixels[srcIdx + 2] + error[pixelIndex + 2];
      const a = srcPixels[srcIdx + 3];
      
      r = Math.max(0, Math.min(255, r));
      g = Math.max(0, Math.min(255, g));
      b = Math.max(0, Math.min(255, b));
      
      const closest = findClosestColor(r, g, b);
      const [cr, cg, cb] = closest.rgb;
      
      dstPixels[pixelIndex] = cr;
      dstPixels[pixelIndex + 1] = cg;
      dstPixels[pixelIndex + 2] = cb;
      dstPixels[pixelIndex + 3] = a;
      
      const errorR = r - cr;
      const errorG = g - cg;
      const errorB = b - cb;
      
      if (x + 1 < w) {
        const nextPixel = (y * w + x + 1) * 4;
        error[nextPixel] += errorR * 7 / 16;
        error[nextPixel + 1] += errorG * 7 / 16;
        error[nextPixel + 2] += errorB * 7 / 16;
      }
      
      if (y + 1 < h && x - 1 >= 0) {
        const nextPixel = ((y + 1) * w + x - 1) * 4;
        error[nextPixel] += errorR * 3 / 16;
        error[nextPixel + 1] += errorG * 3 / 16;
        error[nextPixel + 2] += errorB * 3 / 16;
      }
      
      if (y + 1 < h) {
        const nextPixel = ((y + 1) * w + x) * 4;
        error[nextPixel] += errorR * 5 / 16;
        error[nextPixel + 1] += errorG * 5 / 16;
        error[nextPixel + 2] += errorB * 5 / 16;
      }
      
      if (y + 1 < h && x + 1 < w) {
        const nextPixel = ((y + 1) * w + x + 1) * 4;
        error[nextPixel] += errorR * 1 / 16;
        error[nextPixel + 1] += errorG * 1 / 16;
        error[nextPixel + 2] += errorB * 1 / 16;
      }
    }
  }
  
  img.updatePixels();
  
  return img;
}

function keyPressed() {
  if (key.toLowerCase() === 's') {
    captureImage();
  }
}
