declare module 'butterchurn' {
 interface Visualizer {
  connectAudio(node:AudioNode):void;
  disconnectAudio(node:AudioNode):void;
  loadPreset(preset:unknown,blendSeconds?:number):void;
  setRendererSize(w:number,h:number):void;
  render(options?:unknown):void;
 }
 const butterchurn:{createVisualizer(ctx:AudioContext,canvas:HTMLCanvasElement,options:{width:number;height:number;pixelRatio?:number;textureRatio?:number;meshWidth?:number;meshHeight?:number}):Visualizer};
 export default butterchurn;
}
