import React from 'react';

export const SkeletonCard = () => (
  <div className="bg-white/5 rounded-2xl p-4 animate-pulse h-[180px] w-full flex flex-col">
    <div className="flex justify-between mb-3">
      <div className="h-5 bg-white/10 rounded w-24" />
      <div className="h-5 bg-white/10 rounded w-16" />
    </div>
    <div className="h-4 bg-white/10 rounded w-3/4 mb-2" />
    <div className="h-4 bg-white/10 rounded w-1/2 mb-4" />
    <div className="flex gap-2 mt-auto">
      <div className="h-8 bg-white/10 rounded-lg flex-1" />
      <div className="h-8 bg-white/10 rounded-lg w-8" />
      <div className="h-8 bg-white/10 rounded-lg w-8" />
    </div>
  </div>
);

export const SkeletonLoader = ({ count = 6 }: { count?: number }) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  );
};

export default SkeletonLoader;
