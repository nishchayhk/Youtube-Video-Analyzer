import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { JsonFileCache } from "./cache.js";
import { selectCommentsForAI } from "./comment-utils.js";
import { config } from "./config.js";
import { AppError, publicError } from "./errors.js";
import { GeminiAnalyzer } from "./gemini.js";
import { buildPublicResult } from "./scoring.js";
import { fetchYouTubeBundle } from "./youtube.js";
const __dirname=path.dirname(fileURLToPath(import.meta.url));
const requestSchema=z.object({videoId:z.string().regex(/^[A-Za-z0-9_-]{11}$/, "Invalid YouTube video ID."),mode:z.enum(["full","quick"]).default("full"),forceRefresh:z.boolean().optional().default(false)});
export function createApp(overrides={}){
 const c=overrides.config||config;
 const fetchBundle=overrides.fetchYouTubeBundle||fetchYouTubeBundle;
 const analyzer=overrides.analyzer||new GeminiAnalyzer({apiKey:c.geminiApiKey,model:c.geminiModel});
 const cache=overrides.cache||new JsonFileCache(path.resolve(__dirname,"../data/cache.json"),c.cacheHours*3600000);
 const app=express();app.disable("x-powered-by");app.use(helmet({crossOriginResourcePolicy:false}));
 app.use(cors({origin(origin,cb){if(!origin||origin.startsWith("chrome-extension://")||c.allowedOrigins.includes(origin)||/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin))return cb(null,true);return cb(new AppError("Origin is not allowed.",{code:"CORS_NOT_ALLOWED",status:403}));},methods:["GET","POST","DELETE","OPTIONS"],allowedHeaders:["Content-Type","X-Extension-Token"]}));
 app.use(express.json({limit:"100kb"}));
 app.get("/health",(req,res)=>{const missing=[];if(!c.youtubeApiKey)missing.push("YOUTUBE_API_KEY");if(!c.geminiApiKey)missing.push("GEMINI_API_KEY");res.status(missing.length?503:200).json({ok:!missing.length,service:"youtube-ai-quality-analyzer",version:"2.0.0",model:c.geminiModel,missingConfiguration:missing,timestamp:new Date().toISOString()});});
 app.use("/api",rateLimit({windowMs:15*60*1000,limit:40,standardHeaders:"draft-8",legacyHeaders:false,message:{ok:false,error:{code:"RATE_LIMITED",message:"Too many analysis requests. Try again later."}}}),tokenMiddleware(c.extensionAccessToken));
 app.post("/api/analyze",async(req,res,next)=>{try{const input=requestSchema.parse(req.body||{});const missing=[];if(!c.youtubeApiKey)missing.push("YOUTUBE_API_KEY");if(!c.geminiApiKey)missing.push("GEMINI_API_KEY");if(missing.length)throw new AppError(`Backend configuration is missing: ${missing.join(", ")}.`,{code:"BACKEND_NOT_CONFIGURED",status:503});const key=`v2:${input.videoId}:${input.mode}:${c.geminiModel}`;if(!input.forceRefresh){const hit=await cache.get(key);if(hit)return res.json({ok:true,result:{...hit,fromCache:true}});}const bundle=await fetchBundle(input.videoId,c.youtubeApiKey,c.maxComments);const selected=selectCommentsForAI(bundle.comments,c.maxComments);const ai=await analyzer.analyze({video:bundle.video,comments:selected,commentsWarning:bundle.commentsWarning,mode:input.mode});const result=buildPublicResult({video:bundle.video,aiResult:ai.analysis,commentsFetched:bundle.comments.length,commentsSelected:selected.length,model:c.geminiModel,analysisMode:ai.analysisMode,fallbackReason:ai.fallbackReason,fromCache:false});await cache.set(key,result);res.json({ok:true,result});}catch(e){next(e);}});
 app.delete("/api/cache",async(req,res,next)=>{try{await cache.clear();res.json({ok:true});}catch(e){next(e);}});
 app.use((req,res)=>res.status(404).json({ok:false,error:{code:"NOT_FOUND",message:"Route not found."}}));
 app.use((error,req,res,next)=>{if(error instanceof z.ZodError)return res.status(400).json({ok:false,error:{code:"INVALID_REQUEST",message:error.issues.map(i=>i.message).join(" ")}});const e=error instanceof AppError?error:new AppError(error?.message||"Unexpected server error.",{code:"INTERNAL_ERROR",status:500});if(e.status>=500)console.error(e);res.status(e.status||500).json({ok:false,error:publicError(e)});});
 return app;
}
function tokenMiddleware(expected){return(req,res,next)=>{if(!expected)return next();const supplied=String(req.get("X-Extension-Token")||"");if(supplied&&safeEqual(supplied,expected))return next();next(new AppError("The extension access token is missing or invalid.",{code:"UNAUTHORIZED_EXTENSION",status:401}));};}
function safeEqual(a,b){if(a.length!==b.length)return false;let r=0;for(let i=0;i<a.length;i++)r|=a.charCodeAt(i)^b.charCodeAt(i);return r===0;}
