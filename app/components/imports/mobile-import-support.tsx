"use client";

import {useEffect} from "react";
import {CategoryIcon} from "../category-icon";
import type {Category} from "../../lib/finance-ui";

export function ImportProgress({step, family, busy}: {step:string; family:string; busy:boolean}) {
  const current=step==="configure"?0:step==="mapping"?1:step==="complete"?3:2;
  return <div className="import-mobile-context"><p>{family}</p><ol aria-label="Etapas da importação">{["Arquivo","Mapeamento","Conferência","Conclusão"].map((label,index)=><li key={label} aria-current={index===current?"step":undefined} className={index<current?"completed":undefined}><span aria-hidden="true">{index+1}</span>{label}</li>)}</ol>{busy&&<p role="status" aria-live="polite">{step==="confirming"?"Salvando a importação. Aguarde…":"Preparando o arquivo para conferência…"}</p>}</div>;
}

export function ImportCategoryPreview({category,name}: {category?:Category; name:string}) {
  return <div className="import-category-preview"><CategoryIcon category={category} size={36}/><span>{name}</span></div>;
}

/** Viewport handling is scoped to the import editor, including its nested selector. */
export function ImportEditorSupport() {
  useEffect(()=>{
    const editor=document.querySelector<HTMLElement>(".import-editor-modal");
    const media=window.matchMedia("(max-width: 800px)");
    const previous=document.body.style.overflow;
    const background: {element:HTMLElement; inert:boolean}[]=[];
    let ancestor:HTMLElement|null=editor?.parentElement??null;
    while(ancestor&&ancestor!==document.body){
      const parent:HTMLElement|null=ancestor.parentElement;
      if(!parent)break;
      for(const sibling of parent.children)if(sibling!==ancestor&&sibling instanceof HTMLElement)background.push({element:sibling,inert:sibling.inert});
      ancestor=parent;
    }
    const resize=()=>{
      if(!editor)return;
      editor.style.setProperty("--import-editor-height",`${window.visualViewport?.height??window.innerHeight}px`);
      document.body.style.overflow=media.matches?"hidden":previous;
      background.forEach(({element,inert})=>{element.inert=media.matches||inert;});
    };
    const focus=(event:FocusEvent)=>{if(media.matches&&event.target instanceof HTMLElement&&editor?.contains(event.target))event.target.scrollIntoView({block:"nearest"});};
    resize();media.addEventListener("change",resize);window.visualViewport?.addEventListener("resize",resize);editor?.addEventListener("focusin",focus);
    return ()=>{media.removeEventListener("change",resize);window.visualViewport?.removeEventListener("resize",resize);editor?.removeEventListener("focusin",focus);background.forEach(({element,inert})=>{element.inert=inert;});document.body.style.overflow=previous;};
  },[]);
  return null;
}
