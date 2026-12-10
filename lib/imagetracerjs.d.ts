declare module 'imagetracerjs' {
  const tracer: {
    imagedataToSVG(image: ImageData, options: Record<string, number | boolean>): string;
  };
  export default tracer;
}
