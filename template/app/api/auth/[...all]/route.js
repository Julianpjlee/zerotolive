import { getAuth } from "@/lib/auth";

async function handler(request) {
  try {
    return await (await getAuth()).handler(request);
  } catch (error) {
    console.error("登入服務無法使用", error);
    return Response.json({ code: "AUTH_UNAVAILABLE", message: "Service unavailable" }, { status: 503 });
  }
}

export { handler as GET, handler as POST };
