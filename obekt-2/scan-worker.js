import {recognize} from './recognize.js';
self.onmessage=({data})=>{
  try{self.postMessage({boxes:recognize(data)})}
  catch{self.postMessage({error:true,boxes:[]})}
};
