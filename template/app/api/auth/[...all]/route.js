import { getAuth } from "@/lib/auth";

async function handler(request) {
  let auth;
  try {
    auth = await getAuth();
  } catch (error) {
    console.error("登入服務無法啟動", error);
    return Response.json({ code: "AUTH_UNAVAILABLE", message: "Service unavailable" }, { status: 503 });
  }
  return auth.handler(request);
}

export { handler as GET, handler as POST };
