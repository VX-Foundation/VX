/**
 * Core-facing export for Official Optional Library package metadata discovery.
 * Discovery is metadata-driven and never enabled by finding source extensions.
 */
export {
  OFFICIAL_OPTIONAL_LIBRARY_AUTHORITY,
  OFFICIAL_OPTIONAL_LIBRARY_METADATA_SCHEMA_VERSION,
  OfficialOptionalLibraryRegistry,
  OfficialOptionalLibraryRegistryError,
  discoverInstalledOfficialOptionalLibraries,
  hasOfficialOptionalLibraryMetadata,
  loadInstalledOfficialOptionalLibrary,
  validateOfficialOptionalLibraryPackageManifest
} from '@vx-foundation/interop/optional-library-registry';

export type {
  DiscoverOfficialOptionalLibrariesOptions,
  OfficialOptionalLibraryAdapterMetadata,
  OfficialOptionalLibraryCompatibility,
  OfficialOptionalLibraryDiagnostic,
  OfficialOptionalLibraryDiagnosticSeverity,
  OfficialOptionalLibraryKind,
  OfficialOptionalLibraryMetadata,
  OfficialOptionalLibraryPackageManifest,
  RegisteredOfficialOptionalLibrary
} from '@vx-foundation/interop/optional-library-registry';
