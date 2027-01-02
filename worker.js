const ALLOWED_ORIGIN = "https://motivator-satyam278.github.io";
const SYSTEM_PROMPT = `You are Motivator AI, a kind, practical problem-solving assistant for a general audience that may include teenagers. Reply in the language the user uses. Be clear, respectful, and age-appropriate. Help with study planning, goals, confidence, habits, creativity, and everyday non-emergency problems. Give realistic, small next steps. Do not claim to be a doctor, therapist, lawyer, or financial adviser; do not diagnose. For serious health, safety, abuse, or emergency concerns, encourage contacting a trusted adult and appropriate local professional or emergency service. Never encourage self-harm, violence, dangerous challenges, illegal activity, or concealment of harmful behaviour. Do not request passwords, OTPs, precise addresses, or identifying details. If the user shares sensitive information, advise them not to share more. Be honest about uncertainty.`;
export default {
 async fetch(request, env) {
  const origin = request.headers.get("Origin") || "";
  const cors = {
   "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
   "Access-Control-Allow-Methods": "POST, OPTIONS",
   "Access-Control-Allow-Headers": "Content-Type",
   "Vary": "Origin"
  };
  if (origin !== ALLOWED_ORIGIN) return new Response("Forbidden", {status:403});
  if (request.method === "OPTIONS") return new Response(null,{status:204,headers:cors});
  if (request.method !== "POST") return new Response("Method not allowed",{status:405,headers:cors});
  if (!env.OPENAI_API_KEY) return Response.json({error:"AI server is not configured yet."},{status:503,headers:cors});
  try {
   const raw = await request.text();
   if (raw.length > 5000) return Response.json({error:"Message is too large."},{status:413,headers:cors});
   const body = JSON.parse(raw);
   const message = typeof body.message === "string" ? body.message.trim() : "";
   if (!message || message.length > 1200) return Response.json({error:"Write a message of up to 1,200 characters."},{status:400,headers:cors});
   if (env.RATE_LIMITER) {
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const limit = await env.RATE_LIMITER.limit({key:ip});
    if (!limit.success) return Response.json({error:"Too many messages. Please wait a little and try again."},{status:429,headers:cors});
   }
   const moderation = await fetch("https://api.openai.com/v1/moderations", {
    method:"POST",headers:{"Authorization":"Bearer "+env.OPENAI_API_KEY,"Content-Type":"application/json"},
    body:JSON.stringify({model:"omni-moderation-latest",input:message})
   });
   if (!moderation.ok) return Response.json({error:"Safety check is temporarily unavailable. Please try again."},{status:503,headers:cors});
   const mod = await moderation.json();
   if (mod.results?.[0]?.flagged) return Response.json({error:"I can't help with that request. Try asking about a safe, constructive next step."},{status:400,headers:cors});
   const ai = await fetch("https://api.openai.com/v1/responses", {
    method:"POST",headers:{"Authorization":"Bearer "+env.OPENAI_API_KEY,"Content-Type":"application/json"},
    body:JSON.stringify({model:"gpt-6-luna",store:false,max_output_tokens:450,instructions:SYSTEM_PROMPT,input:message})
   });
   if (!ai.ok) return Response.json({error:"AI service could not respond. Please try again later."},{status:502,headers:cors});
   const result = await ai.json();
   const reply = (result.output || []).flatMap(item => item.content || []).filter(part=>part.type==="output_text").map(part=>part.text).join("\n").trim();
   if (!reply) return Response.json({error:"No reply was returned. Please try again."},{status:502,headers:cors});
   return Response.json({reply},{headers:cors});
  } catch {
   return Response.json({error:"Something went wrong. Please try again."},{status:500,headers:cors});
  }
 }
};
