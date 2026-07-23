/**
 * Client-side web glue — replaces the Spring Boot backend.
 * All operations run in the browser against a loaded OdxDatabase.
 */

export { buildTree, searchTree } from "./tree-builder";
export { buildEncodeForm, encode, decode } from "./codec-service";
