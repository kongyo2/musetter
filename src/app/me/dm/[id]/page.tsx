import { redirect } from "next/navigation";

export default async function MeDmDetailRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/messages?c=${encodeURIComponent(id)}`);
}
