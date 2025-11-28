"use client";

import { useState } from "react";
import { X, ChevronLeft, ChevronRight } from "lucide-react";
import { getProxiedImageUrl } from "@/lib/utils/imageProxy";

interface MediaDisplayProps {
  url: string;
  className?: string;
}

export function MediaDisplay({ url, className = "" }: MediaDisplayProps) {
  const [showModal, setShowModal] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);

  if (!url) return null;

  // カンマ区切りで複数URLをサポート（ローカルと外部URLの両方を許可）
  const urls = url.split(",").map(u => u.trim()).filter(u => u.length > 0);
  if (urls.length === 0) return null;
  
  // 外部URLはプロキシ経由に変換
  const processedUrls = urls.map(u => {
    if (u.startsWith("/uploads/") || u.startsWith("/") || u.startsWith("data:") || u.startsWith("blob:")) {
      return u;
    }
    return getProxiedImageUrl(u);
  });

  const isVideo = (u: string) => u.match(/\.(mp4|webm|mov|avi)$/i);
  const isAudio = (u: string) => u.match(/\.(mp3|wav|ogg)$/i);

  // 単一メディアの場合
  if (processedUrls.length === 1) {
    const singleUrl = processedUrls[0];
    if (isVideo(singleUrl)) {
      return (
        <video
          src={singleUrl}
          controls
          className={`max-w-full rounded-2xl border border-border ${className}`}
          onClick={(e) => e.stopPropagation()}
        />
      );
    }

    if (isAudio(singleUrl)) {
      return (
        <audio
          src={singleUrl}
          controls
          className={`w-full ${className}`}
          onClick={(e) => e.stopPropagation()}
        />
      );
    }

    return (
      <>
        <img
          src={singleUrl}
          alt="投稿画像"
          loading="lazy"
          className={`max-w-full rounded-2xl border border-border cursor-pointer hover:opacity-90 transition-opacity ${className}`}
          onClick={(e) => {
            e.stopPropagation();
            setShowModal(true);
          }}
        />
        {showModal && (
          <ImageModal
            urls={processedUrls}
            currentIndex={0}
            onClose={() => setShowModal(false)}
            onIndexChange={() => {}}
          />
        )}
      </>
    );
  }

  // 複数画像の場合
  const gridClass = processedUrls.length === 2 
    ? "grid-cols-2" 
    : processedUrls.length === 3 
    ? "grid-cols-2" 
    : "grid-cols-2";

  return (
    <>
      <div className={`grid gap-0.5 rounded-2xl overflow-hidden border border-border ${gridClass} ${className}`}>
        {processedUrls.slice(0, 4).map((mediaUrl, index) => {
          if (isVideo(mediaUrl)) {
            return (
              <video
                key={index}
                src={mediaUrl}
                controls
                className={`w-full h-full object-cover ${urls.length === 3 && index === 0 ? "row-span-2" : ""}`}
                onClick={(e) => e.stopPropagation()}
              />
            );
          }
          return (
            <img
              key={index}
              src={mediaUrl}
              alt={`投稿画像 ${index + 1}`}
              loading="lazy"
              className={`w-full object-cover cursor-pointer hover:opacity-90 transition-opacity ${
                processedUrls.length === 1 ? "max-h-96" : 
                processedUrls.length === 2 ? "h-48" : 
                processedUrls.length === 3 && index === 0 ? "row-span-2 h-full" : 
                processedUrls.length === 3 ? "h-24" : "h-36"
              }`}
              onClick={(e) => {
                e.stopPropagation();
                setCurrentIndex(index);
                setShowModal(true);
              }}
            />
          );
        })}
      </div>
      {showModal && (
        <ImageModal
          urls={processedUrls}
          currentIndex={currentIndex}
          onClose={() => setShowModal(false)}
          onIndexChange={setCurrentIndex}
        />
      )}
    </>
  );
}

function ImageModal({
  urls,
  currentIndex,
  onClose,
  onIndexChange,
}: {
  urls: string[];
  currentIndex: number;
  onClose: () => void;
  onIndexChange: (index: number) => void;
}) {
  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    onIndexChange(currentIndex > 0 ? currentIndex - 1 : urls.length - 1);
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    onIndexChange(currentIndex < urls.length - 1 ? currentIndex + 1 : 0);
  };

  return (
    <div
      className="fixed inset-0 z-[200] bg-black/90 flex items-center justify-center"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="absolute top-4 left-4 p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors z-10"
        aria-label="閉じる"
      >
        <X className="h-6 w-6" />
      </button>

      {urls.length > 1 && (
        <>
          <button
            type="button"
            onClick={handlePrev}
            className="absolute left-4 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors z-10"
            aria-label="前の画像"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            className="absolute right-4 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors z-10"
            aria-label="次の画像"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        </>
      )}

      <img
        src={urls[currentIndex]}
        alt={`投稿画像 ${currentIndex + 1}`}
        className="max-w-[90vw] max-h-[90vh] object-contain"
        onClick={(e) => e.stopPropagation()}
      />

      {urls.length > 1 && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2">
          {urls.map((_, index) => (
            <button
              key={index}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onIndexChange(index);
              }}
              className={`w-2 h-2 rounded-full transition-colors ${
                index === currentIndex ? "bg-white" : "bg-white/50"
              }`}
              aria-label={`画像 ${index + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
