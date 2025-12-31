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
let cameraFacingMode = 'environment';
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
  
  // Freeze the video frame
  if (video && video.elt) {
    video.elt.pause();
  }
  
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
        // Resume video after share completes
        if (video && video.elt) {
          video.elt.play();
        }
        return;
      }
    } catch (err) {
      // User cancelled share or share failed, fall back to download
      if (err.name !== 'AbortError') {
        console.log('Share failed, falling back to download:', err);
      }
    }
    // Resume video if share was cancelled or failed
    if (video && video.elt) {
      video.elt.play();
    }
  }
  
  // Fallback: standard download (resume immediately on desktop)
  saveCanvas(filename.replace('.png', ''), 'png');
  if (video && video.elt) {
    video.elt.play();
  }
}

async function initializeCamerasWithEnumeration() {
  try {
    // Request camera permission first to get full device labels
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    stream.getTracks().forEach(track => track.stop());
    
    // Now enumerate all video devices
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoDevices = devices.filter(device => device.kind === 'videoinput');
    
    // Find specific camera types by label
    const findCamera = (keywords) => {
      return videoDevices.find(d => {
        const label = d.label.toLowerCase();
        return keywords.some(k => label.includes(k));
      });
    };
    
    // Identify the 3 back lenses we care about
    const ultraWideCamera = findCamera(['ultra wide', 'ultra-wide', '0.5x']);
    const wideCamera = findCamera(['back camera']) || 
                       videoDevices.find(d => {
                         const label = d.label.toLowerCase();
                         return label.includes('wide') && 
                                !label.includes('ultra') && 
                                label.includes('back');
                       });
    const telephotoCamera = findCamera(['telephoto', '3x']);
    
    // Front camera
    const frontCamera = findCamera(['front', 'facetime', 'user']);
    
    // Store identified cameras
    window.ultraWideCamera = ultraWideCamera;
    window.wideCamera = wideCamera;
    window.telephotoCamera = telephotoCamera;
    window.frontCamera = frontCamera;
    
    // Set available cameras based on facing mode
    if (cameraFacingMode === 'user') {
      availableCameras = frontCamera ? [frontCamera] : [];
    } else {
      // Only include the 3 lenses we want
      availableCameras = [ultraWideCamera, wideCamera, telephotoCamera].filter(Boolean);
    }
    
    // Fallback if we couldn't identify cameras
    if (availableCameras.length === 0) {
      availableCameras = videoDevices;
    }
    
    // Build lens selector UI
    buildLensSelector();
    
    // Start with the wide (1×) camera by default
    if (availableCameras.length > 0) {
      // Find the index of the wide camera (1×)
      const wideIndex = availableCameras.findIndex(c => c.deviceId === window.wideCamera?.deviceId);
      switchToCamera(wideIndex !== -1 ? wideIndex : 0);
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
  
  // Only show selector for back cameras
  if (cameraFacingMode !== 'environment') {
    container.style.display = 'none';
    return;
  }
  
  // Use the stored camera references
  const ultraWide = window.ultraWideCamera;
  const wide = window.wideCamera;
  const telephoto = window.telephotoCamera;
  
  // Build exactly 3 buttons: 0.5×, 1×, 3×
  const lensOptions = [
    { label: '0.5', camera: ultraWide },
    { label: '1', camera: wide },
    { label: '3', camera: telephoto }
  ];
  
  // Only show if we have at least 2 lenses
  const availableLenses = lensOptions.filter(l => l.camera);
  if (availableLenses.length <= 1) {
    container.style.display = 'none';
    return;
  }
  
  container.style.display = 'flex';
  
  lensOptions.forEach(lens => {
    const btn = document.createElement('button');
    btn.className = 'lens-btn';
    
    // Check if this is the currently active camera
    if (lens.camera && availableCameras[currentCameraIndex] && 
        lens.camera.deviceId === availableCameras[currentCameraIndex].deviceId) {
      btn.classList.add('active');
    }
    
    if (!lens.camera) {
      btn.classList.add('disabled');
    }
    
    btn.textContent = lens.label;
    
    if (lens.camera) {
      btn.addEventListener('click', () => switchToCameraByDeviceId(lens.camera.deviceId));
    }
    
    container.appendChild(btn);
  });
}

function switchToCameraByDeviceId(deviceId) {
  // Find the index in availableCameras
  const index = availableCameras.findIndex(c => c.deviceId === deviceId);
  if (index !== -1) {
    switchToCamera(index);
  }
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
  
  // Rebuild lens selector to update active state
  buildLensSelector();
}

function flipCamera() {
  if (cameraFacingMode === 'user') {
    cameraFacingMode = 'environment';
    // Only include the 3 lenses we want
    availableCameras = [window.ultraWideCamera, window.wideCamera, window.telephotoCamera].filter(Boolean);
  } else {
    cameraFacingMode = 'user';
    availableCameras = window.frontCamera ? [window.frontCamera] : [];
  }
  
  if (video && video.elt && video.elt.srcObject) {
    video.elt.srcObject.getTracks().forEach(track => track.stop());
  }
  video.remove();
  
  // Rebuild lens selector for new facing mode
  buildLensSelector();
  
  if (availableCameras.length > 0) {
    // Default to wide (1×) lens when switching to back camera
    if (cameraFacingMode === 'environment') {
      const wideIndex = availableCameras.findIndex(c => c.deviceId === window.wideCamera?.deviceId);
      currentCameraIndex = wideIndex !== -1 ? wideIndex : 0;
    } else {
      currentCameraIndex = 0;
    }
    switchToCamera(currentCameraIndex);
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
