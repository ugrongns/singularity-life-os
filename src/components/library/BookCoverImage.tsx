'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useState, useEffect } from 'react';

interface BookCoverImageProps {
  src?: string | null;
  alt: string;
  style?: React.CSSProperties;
  eager?: boolean;
  fallback: React.ReactNode;
}

export default function BookCoverImage({
  src,
  alt,
  style,
  eager = false,
  fallback
}: BookCoverImageProps) {
  const cleanSrc = typeof src === 'string' ? src.trim() : '';
  const [stage, setStage] = useState<'direct' | 'proxy' | 'failed'>('direct');

  useEffect(() => {
    setStage('direct');
  }, [cleanSrc]);

  if (!cleanSrc || stage === 'failed') {
    return <>{fallback}</>;
  }

  const isExternalHttps = cleanSrc.startsWith('https://');
  const resolvedSrc =
    stage === 'proxy' && isExternalHttps
      ? `/api/library/cover?url=${encodeURIComponent(cleanSrc)}`
      : cleanSrc;

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      style={style}
      onError={() => {
        if (stage === 'direct' && isExternalHttps) {
          setStage('proxy');
        } else {
          setStage('failed');
        }
      }}
    />
  );
}
