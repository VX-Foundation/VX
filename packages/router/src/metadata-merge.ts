import type { RouteMetadata } from './types.js';

/** Merges inherited metadata without discarding nested layout values. */
export function mergeRouteMetadata(parent: RouteMetadata, child?: RouteMetadata): RouteMetadata {
  if (!child) return parent;
  return {
    ...parent,
    ...child,
    ...(child.alternates
      ? { alternates: Object.freeze(child.alternates.map((entry) => Object.freeze({ ...entry }))) }
      : parent.alternates ? { alternates: parent.alternates } : {}),
    ...(parent.openGraph || child.openGraph ? {
      openGraph: {
        ...parent.openGraph,
        ...child.openGraph,
        ...(child.openGraph?.images
          ? { images: Object.freeze([...child.openGraph.images]) }
          : parent.openGraph?.images ? { images: parent.openGraph.images } : {})
      }
    } : {}),
    ...(parent.twitter || child.twitter ? {
      twitter: {
        ...parent.twitter,
        ...child.twitter,
        ...(child.twitter?.images
          ? { images: Object.freeze([...child.twitter.images]) }
          : parent.twitter?.images ? { images: parent.twitter.images } : {})
      }
    } : {}),
    ...(child.structuredData !== undefined
      ? { structuredData: child.structuredData }
      : parent.structuredData !== undefined ? { structuredData: parent.structuredData } : {}),
    custom: { ...parent.custom, ...child.custom }
  };
}
