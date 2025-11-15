// Color palette for dithering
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
let currentCanvasWidth = 600;
let currentCanvasHeight = 800;
let needsResize = false;
let cameraFacingMode = 'user'; // 'user' for front, 'environment' for back

function setup() {
  const isMobile = window.innerWidth <= 600;
  if (isMobile) {
    const canvasWidth = window.innerWidth;
    const canvasHeight = (canvasWidth / 600) * 800; 
    createCanvas(canvasWidth, canvasHeight);
  } else {
    createCanvas(600, 800);
  }
  
  noSmooth();
  
  // Center the canvas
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
  
  // Initialize video capture
  if (isMobile) {
    video = createCapture({
      audio: false,
      video: {
        facingMode: {
          exact: cameraFacingMode
        }
      }
    });
  } else {
    video = createCapture(VIDEO);
  }
  video.hide();
  
  const shutterButton = document.getElementById('shutter-button');
  shutterButton.addEventListener('click', captureImage);
  
  const flipButton = document.getElementById('flip-button');
  flipButton.addEventListener('click', flipCamera);
  
  // Setup size slider
  const sizeSlider = document.getElementById('size-slider');
  
  // Reset slider to default value to ensure thumb position is correct
  sizeSlider.value = 1;
  
  const updateResolution = (e) => {
    const multiplier = parseFloat(e.target.value);
    console.log('Slider value:', e.target.value, 'Multiplier:', multiplier);
    currentCanvasWidth = Math.round(600 * multiplier);
    currentCanvasHeight = Math.round(800 * multiplier);
    console.log('New resolution:', currentCanvasWidth, 'x', currentCanvasHeight);
    needsResize = true;
  };
  
  sizeSlider.addEventListener('input', updateResolution);
  sizeSlider.addEventListener('change', updateResolution);
}

function captureImage() {
  saveCanvas('sunset-dither-' + Date.now(), 'png');
  flashAlpha = 255;
}

function flipCamera() {
  // Toggle between front and back camera (mobile only)
  if (cameraFacingMode === 'user') {
    cameraFacingMode = 'environment';
  } else {
    cameraFacingMode = 'user';
  }
  
  // Stop current video stream properly
  if (video && video.elt && video.elt.srcObject) {
    video.elt.srcObject.getTracks().forEach(track => track.stop());
  }
  video.remove();
  
  // Create new capture with new facing mode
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

function draw() {
  // Handle sketch resolution change
  if (needsResize) {
    pixelDensity(currentCanvasWidth / width);
    needsResize = false;
  }
  
  background(0);
  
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
  
  if (showDithered) {
    ditheredImage = applyFloydSteinbergDither();
    image(ditheredImage, drawX, drawY, drawWidth, drawHeight);
  } else {
    image(video, drawX, drawY, drawWidth, drawHeight);
  }
  
  if (flashAlpha > 0) {
    fill(220, 182, 151, flashAlpha);
    rect(0, 0, width, height);
    flashAlpha *= 0.5; 
  }
  
  // Update resolution display
  const resolutionDisplay = document.getElementById('resolution-display');
  resolutionDisplay.textContent = currentCanvasWidth + 'x' + currentCanvasHeight;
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
  const w = video.width;
  const h = video.height;
  
  const img = createImage(w, h);
  
  video.loadPixels();
  img.loadPixels();
  
  const srcPixels = video.pixels;
  const dstPixels = img.pixels;
  
  const error = Array(srcPixels.length).fill(0);
  
  for (let i = 0; i < srcPixels.length; i += 4) {
    const pixelIndex = i / 4;
    const x = pixelIndex % w;
    const y = Math.floor(pixelIndex / w);
    
    let r = srcPixels[i] + error[i];
    let g = srcPixels[i + 1] + error[i + 1];
    let b = srcPixels[i + 2] + error[i + 2];
    const a = srcPixels[i + 3];
    
    r = Math.max(0, Math.min(255, r));
    g = Math.max(0, Math.min(255, g));
    b = Math.max(0, Math.min(255, b));
    
    const closest = findClosestColor(r, g, b);
    const [cr, cg, cb] = closest.rgb;
    
    dstPixels[i] = cr;
    dstPixels[i + 1] = cg;
    dstPixels[i + 2] = cb;
    dstPixels[i + 3] = a;
    
    const errorR = r - cr;
    const errorG = g - cg;
    const errorB = b - cb;
    
    if (x + 1 < w) {
      const nextPixel = (pixelIndex + 1) * 4;
      error[nextPixel] += errorR * 7 / 16;
      error[nextPixel + 1] += errorG * 7 / 16;
      error[nextPixel + 2] += errorB * 7 / 16;
    }
    
    if (y + 1 < h && x - 1 >= 0) {
      const nextPixel = (pixelIndex + w - 1) * 4;
      error[nextPixel] += errorR * 3 / 16;
      error[nextPixel + 1] += errorG * 3 / 16;
      error[nextPixel + 2] += errorB * 3 / 16;
    }
    
    if (y + 1 < h) {
      const nextPixel = (pixelIndex + w) * 4;
      error[nextPixel] += errorR * 5 / 16;
      error[nextPixel + 1] += errorG * 5 / 16;
      error[nextPixel + 2] += errorB * 5 / 16;
    }
    
    if (y + 1 < h && x + 1 < w) {
      const nextPixel = (pixelIndex + w + 1) * 4;
      error[nextPixel] += errorR * 1 / 16;
      error[nextPixel + 1] += errorG * 1 / 16;
      error[nextPixel + 2] += errorB * 1 / 16;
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
