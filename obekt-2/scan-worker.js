import {recognize} from './recognize.js';
import {detectSheet,rectify} from './perspective.js';
self.onmessage=({data})=>{
  try{
    const {pixels,points}=data;
    if(points){
      const out=rectify(pixels,points);
      self.postMessage({boxes:recognize(out),out},[out.data.buffer]);
    }else self.postMessage({boxes:recognize(pixels),corners:detectSheet(pixels)});
  }catch(e){self.postMessage({error:e.message,boxes:[]})}
};
