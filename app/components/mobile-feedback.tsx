"use client";

import {Children, cloneElement, isValidElement, useEffect, useId, useRef, useState, useSyncExternalStore, type FormHTMLAttributes, type ReactNode, type ReactElement, type ChangeEvent, type InvalidEvent} from "react";
import {Icon} from "./icons";
import {FinancialDateInput, FinancialMoneyInput, FinancialSelect} from "./financial-fields";
import {useMobileNavigationGuard} from "./mobile-history";

const subscribe=(notify:()=>void)=>{const media=window.matchMedia("(max-width: 800px)");media.addEventListener("change",notify);return()=>media.removeEventListener("change",notify);};
const mobileSnapshot=()=>window.matchMedia("(max-width: 800px)").matches;
type Field="amount"|"description"|"category"|"person"|"payment"|"date"|"installments"|"name"|"email";
type Feedback={message:string;tone:string}|null;
type ControlProps={children?:ReactNode;type?:string;name?:string;label?:string;disabled?:boolean;className?:string;"aria-label"?:string;"aria-describedby"?:string;onChange?:(event:ChangeEvent<HTMLInputElement>)=>void;onInvalid?:(event:InvalidEvent<HTMLInputElement>)=>void};

/** Presentation routing only: unknown/network/business errors remain in the existing notice. */
export function feedbackFieldForMessage(message:string):Field|null {
  if(/^(não foi possível|falha|categoria com|método com)/i.test(message))return null;
  if(/^(informe um valor|valor inválido)/i.test(message))return "amount";
  if(/^a descrição deve/i.test(message))return "description";
  if(/^selecione uma categoria/i.test(message))return "category";
  if(/^selecione (um integrante|uma pessoa)/i.test(message))return "person";
  if(/^selecione uma forma de pagamento/i.test(message))return "payment";
  if(/^selecione uma data/i.test(message))return "date";
  if(/^(o número de parcelas|a última parcela)/i.test(message))return "installments";
  if(/^(informe um nome|a categoria deve conter|a forma de pagamento deve conter)/i.test(message))return "name";
  return null;
}
export function nativeFeedbackMessage(validity:Partial<ValidityState>,label:string,select=false,fallback="Confira este campo.") {
  if(validity.valueMissing)return `${select?"Selecione":"Preencha"} ${label}.`;
  if(validity.typeMismatch||validity.badInput)return `Informe ${label} em um formato válido.`;
  return fallback;
}
function labelText(children:ReactNode):string {
  return Children.toArray(children).filter(child=>typeof child==="string"||typeof child==="number").join("").trim();
}
function fieldForLabel(label:string):Field|null {
  if(/^(valor)/i.test(label))return "amount";
  if(/descrição|onde foi gasto|local ou/i.test(label))return "description";
  if(/categoria/i.test(label))return "category";
  if(/pagamento/i.test(label))return "payment";
  if(/integrante|quem lançou|pessoa/i.test(label))return "person";
  if(/parcel/i.test(label))return "installments";
  if(/data|mês de destino/i.test(label))return "date";
  if(/e-mail/i.test(label))return "email";
  if(/nome/i.test(label))return "name";
  return null;
}
const isControl=(node:ReactElement<ControlProps>)=>node.type==="input"||node.type==="select"||node.type==="textarea"||node.type===FinancialMoneyInput||node.type===FinancialSelect||node.type===FinancialDateInput;
function firstFieldPath(nodes:ReactNode,field:Field|null,path="",label=""):string|undefined {
  return Children.toArray(nodes).map((child,index)=>{
    if(!isValidElement<ControlProps>(child))return undefined;
    const key=`${path}-${child.key??index}`,props=child.props;
    const title=child.type==="label"?labelText(props.children)||label:props.className?.includes("payment-popover")?"Nome":label;
    if(isControl(child))return field!==null&&fieldForLabel(props["aria-label"]??props.label??title)===field?key:undefined;
    return typeof child.type==="string"||typeof child.type==="symbol"?firstFieldPath(props.children,field,key,title):undefined;
  }).find(value=>value!==undefined);
}

/** Decorates the supplied control tree, never mutating DOM or revalidating financial rules. */
export function MobileFeedbackFields({children,feedback=null,busy=false}:{children:ReactNode;feedback?:Feedback;busy?:boolean}) {
  const mobile=useSyncExternalStore(subscribe,mobileSnapshot,()=>false);
  const id=useId(),root=useRef<HTMLDivElement>(null);
  const [focusRequest,setFocusRequest]=useState(0);
  const previousFocus=useRef(0),previousServer=useRef("");
  const [errors,setErrors]=useState<Record<string,string>>({});
  const [dismissed,setDismissed]=useState<Feedback>(null);
  const serverError=feedback?.tone==="error"&&feedback!==dismissed?feedback.message:"";
  const serverField=feedbackFieldForMessage(serverError);
  useEffect(()=>{
    if(!mobile||busy)return;
    const requested=focusRequest!==previousFocus.current||Boolean(serverError&&previousServer.current!==serverError);
    previousFocus.current=focusRequest;previousServer.current=serverError;
    if(!requested)return;
    // Existing async handlers briefly disable their controls while validating.
    // Focus after their finally block has restored the enabled controls.
    const frame=requestAnimationFrame(()=>{
      const field=root.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not([aria-hidden="true"]):not(:disabled),button[data-invalid="true"]:not(:disabled)');
      if(field){field.focus();field.scrollIntoView({block:"nearest"});}
    });
    return()=>cancelAnimationFrame(frame);
  },[focusRequest,serverError,mobile,busy]);
  if(!mobile)return <>{children}</>;
  const serverPath=firstFieldPath(children,serverField);
  const decorate=(nodes:ReactNode,path="",label=""):ReactNode=>Children.toArray(nodes).map((node,index)=>{
    if(!isValidElement<ControlProps>(node))return node;
    const key=`${path}-${node.key??index}`,props=node.props;
    const title=node.type==="label"?labelText(props.children)||label:props.className?.includes("payment-popover")?"Nome":label;
    const control=isControl(node);
    if(control&&!['checkbox','radio','file','hidden'].includes(props.type??"")){
      const name=props["aria-label"]??props.label??title??"este campo";
      const serverMatch=key===serverPath;
      const error=errors[key]||(serverMatch?serverError:"");
      const errorId=`${id}${key}-error`;
      const select=node.type==="select"||node.type===FinancialSelect;
      return <span key={node.key??key} className="mobile-feedback-control">{cloneElement(node as ReactElement<ControlProps>,{
        disabled:props.disabled||busy,
        "aria-label":props["aria-label"]||title||undefined,
        "aria-describedby":[props["aria-describedby"],error?errorId:null].filter(Boolean).join(" ")||undefined,
        ...{"aria-invalid":error?true:undefined},
        onInvalid:event=>{event.preventDefault();const message=nativeFeedbackMessage(event.currentTarget.validity,name||"este campo",select,event.currentTarget.validationMessage);setFocusRequest(current=>current+1);setErrors(current=>({...current,[key]:message}));props.onInvalid?.(event);},
        onChange:event=>{setErrors(current=>{if(!current[key])return current;const next={...current};delete next[key];return next;});if(serverMatch)setDismissed(feedback);props.onChange?.(event);}
      })}{error&&<small className="mobile-field-feedback" id={errorId} role={errors[key]?"alert":undefined}><Icon name="alert" size={16}/><span>{error}</span></small>}</span>;
    }
    if(control)return cloneElement(node,{disabled:props.disabled||busy});
    if(node.type==="button"){
      const action=props.type==="submit"||/\b(primary|danger-button)\b/.test(props.className??"");
      const pending=busy&&action;
      const text=labelText(props.children);
      const pendingText=/^Salvar/i.test(text)?"Salvando…":/^Criar|^Adicionar/i.test(text)?"Salvando…":/^Excluir|^Apagar/i.test(text)?"Excluindo…":/^Preparar/i.test(text)?"Preparando…":text;
      return cloneElement(node,{disabled:props.disabled||busy,...{"aria-busy":pending||undefined}},pending?<><span className="mobile-feedback-spinner" aria-hidden="true"/>{pendingText||props.children}</>:props.children);
    }
    // Components with their own rendering own their feedback; do not cross that boundary.
    if(typeof node.type!=="string"&&typeof node.type!=="symbol")return node;
    return cloneElement(node,{},decorate(props.children,key,title));
  });
  return <div ref={root} className="mobile-feedback-scope" aria-busy={busy||undefined}>{decorate(children)}{busy&&<p className="mobile-operation-feedback" role="status"><span className="mobile-feedback-spinner" aria-hidden="true"/>Operação em andamento. Aguarde a confirmação.</p>}</div>;
}

export function FeedbackForm({feedback,children,onNavigationDiscard,...props}:FormHTMLAttributes<HTMLFormElement>&{feedback?:Feedback;onNavigationDiscard?:()=>void}) {
  const [dirty,setDirty]=useState(false);
  useMobileNavigationGuard({dirty,busy:props["aria-busy"]===true,discard:()=>{setDirty(false);onNavigationDiscard?.();}});
  return <form {...props} onChangeCapture={event=>{if(mobileSnapshot())setDirty(true);props.onChangeCapture?.(event);}}><MobileFeedbackFields feedback={feedback} busy={props["aria-busy"]===true}>{children}</MobileFeedbackFields></form>;
}
