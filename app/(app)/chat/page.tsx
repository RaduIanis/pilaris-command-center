import { getStore } from "@/lib/store";
import { ChatView } from "@/components/ChatView";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const store = await getStore();
  const messages = await store.listMessages(0);
  return <ChatView initialMessages={messages} />;
}
