import type { Metadata } from "next";
import { HomeView, homeLinks } from "@/features/home";
import { getTranslator } from "@/server/locale";
import { screenById } from "@/shared/config/screens";

const SCREEN = screenById("system.home");

export const metadata: Metadata = { title: SCREEN.title };

export default async function HomePage() {
  const t = await getTranslator();
  return <HomeView links={homeLinks()} sections={null} t={t} />;
}
