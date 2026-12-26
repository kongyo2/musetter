"use client";

import type { ReactNode } from "react";

import { Back } from "@/components/base";
import { MobileNav } from "@/components/layout/MobileNav";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { Sidebar } from "@/components/layout/Sidebar";

export const STICKY = "sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border";
export const WIDE = "flex-1 min-w-0 border-r border-border min-h-screen",
  NARROW = "flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px]",
  PAD = " pb-14 md:pb-0";
export const Shell = ({
  main = WIDE,
  nav,
  children,
}: {
  main?: string;
  nav?: boolean;
  children: ReactNode;
}) => (
  <div className="container mx-auto flex min-h-screen max-w-7xl">
    <Sidebar />
    <main className={main}>{children}</main>
    <RightSidebar />
    {nav && <MobileNav />}
  </div>
);
export const PageHeader = ({ title }: { title: string }) => (
  <div className={STICKY}>
    <div className="flex items-center gap-6 px-4 py-3">
      <Back />
      <div>
        <h1 className="text-xl font-bold">{title}</h1>
      </div>
    </div>
  </div>
);
const state = (text: string) =>
  function State({ message = text }) {
    return (
      <Shell main={WIDE + " flex items-center justify-center"}>
        <div className="text-muted-foreground">{message}</div>
      </Shell>
    );
  };
export const LoadingState = state("読み込み中...");
export const NotFoundState = state("見つかりません");
export const FeedSkeleton = () => (
  <div>
    {[0, 1, 2, 3, 4].map((i) => (
      <div key={i} className="px-4 py-3 border-b border-border animate-pulse">
        <div className="flex gap-3">
          <div className="h-10 w-10 rounded-full bg-secondary flex-shrink-0" />
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex items-center gap-2">
              <div className="h-4 w-24 bg-secondary rounded" />
              <div className="h-4 w-16 bg-secondary rounded" />
            </div>
            <div className="space-y-2">
              <div className="h-4 w-full bg-secondary rounded" />
              <div className="h-4 w-3/4 bg-secondary rounded" />
            </div>
            <div className="flex gap-6 sm:gap-12 mt-3">
              {[0, 1, 2, 3].map((j) => (
                <div key={j} className="h-4 w-8 bg-secondary rounded" />
              ))}
            </div>
          </div>
        </div>
      </div>
    ))}
  </div>
);
