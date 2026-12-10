import tracer from 'imagetracerjs';

self.onmessage = ({ data }: MessageEvent<ImageData>) => {
  self.postMessage(tracer.imagedataToSVG(data, { numberofcolors: 16, viewbox: true, pathomit: 2 }));
};
