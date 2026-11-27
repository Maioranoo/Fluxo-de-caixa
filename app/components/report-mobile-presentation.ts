import type {ReportCategorySlice} from "./report-chart-data";
import {resolveCategoryAppearance} from "../lib/category-appearance";

export type MobileCategorySlice=ReportCategorySlice&{displayKind:"category";percentUnits:number};
export type MobileOthersSlice={displayKind:"others";key:string;name:string;total:number;ratio:number;color:string;percentUnits:number;children:MobileCategorySlice[]};
export type MobileChartSlice=MobileCategorySlice|MobileOthersSlice;
const byKey=(a:{key:string},b:{key:string})=>a.key<b.key?-1:a.key>b.key?1:0;

/** Largest remainder allocation in tenths of a percent, using original integer cents. */
export function mobileReportDistribution(slices:readonly ReportCategorySlice[]) {
  const sorted=slices.filter(slice=>slice.total>0).map(slice=>({...slice})).sort((a,b)=>b.total-a.total||byKey(a,b));
  const total=sorted.reduce((sum,slice)=>sum+BigInt(slice.total),BigInt(0));
  const shares=sorted.map(slice=>{const scaled=BigInt(slice.total)*BigInt(1000);return {...slice,displayKind:"category" as const,percentUnits:Number(scaled/total),remainder:scaled%total};});
  const remaining=1000-shares.reduce((sum,slice)=>sum+slice.percentUnits,0);
  [...shares].sort((a,b)=>a.remainder>b.remainder?-1:a.remainder<b.remainder?1:byKey(a,b)).slice(0,remaining).forEach(slice=>{slice.percentUnits++;});
  const all:MobileCategorySlice[]=shares.map(({remainder,...slice})=>{void remainder;return slice;});
  const leading=all.slice(0,5),children=all.slice(5);
  const others:MobileOthersSlice|null=children.length?{displayKind:"others",key:"visual:others",name:"Outras",total:children.reduce((sum,slice)=>sum+slice.total,0),ratio:children.reduce((sum,slice)=>sum+slice.ratio,0),color:resolveCategoryAppearance({colorKey:"neutral"}).color,percentUnits:children.reduce((sum,slice)=>sum+slice.percentUnits,0),children}:null;
  return {all,leading,others,chart:others?[...leading,others]:leading};
}

export function roundedReportPercent(units:number){return `${new Intl.NumberFormat("pt-BR",{maximumFractionDigits:1}).format(units/10)}%`;}
