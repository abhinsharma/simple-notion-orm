import type { NotionCodec } from "@/orm/codecs/base/codec";
import type { SortDescriptor, TablePredicate } from "@/orm/query/types";
import type { NotionPage } from "@/pages";
import type { Client, EndpointRequestOptions } from "@notionhq/client";
import type { PageObjectResponse, QueryDataSourceParameters } from "@notionhq/client/build/src/api-endpoints.js";

export type ColumnPropertyType =
  | "title"
  | "rich_text"
  | "number"
  | "checkbox"
  | "date"
  | "email"
  | "url"
  | "phone_number"
  | "people"
  | "files"
  | "select"
  | "multi_select"
  | "status"
  | "relation"
  | "unique_id"
  | "created_time"
  | "last_edited_time"
  | "created_by"
  | "last_edited_by"
  | "formula"
  | "rollup";

export type ColumnDef<TValue, TOptional extends boolean, TNullable extends boolean, TPropertyPayload = unknown, TPropertyResponse = unknown> = {
  name: string;
  codec: NotionCodec<TValue, TPropertyPayload, TPropertyResponse>;
  isOptional: TOptional;
  isNullable: TNullable;
  defaultValue?: TValue;
  propertyType: ColumnPropertyType;
  config?: (name: string) => Record<string, unknown>;
  isReadOnly?: boolean;
};

type BaseAnyColumnDef = ColumnDef<unknown, boolean, boolean, unknown, unknown>;

export type AnyColumnDef = Omit<BaseAnyColumnDef, "codec"> & {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous column registries need a shared codec type
  codec: NotionCodec<any, any, any>;
};

export type ColumnValue<TColumn> = TColumn extends ColumnDef<infer TValue, infer _Optional, infer _Nullable, infer _Payload, infer _Response> ? TValue : never;

/** uses property access to work with intersection types (column builders) */
export type ColumnOptional<TColumn> = TColumn extends { isOptional: infer O } ? O : never;

/** uses property access to work with intersection types (column builders) */
export type ColumnNullable<TColumn> = TColumn extends { isNullable: infer N } ? N : never;

type Simplify<T> = { [K in keyof T]: T[K] } & {};

type ColumnInputValue<TColumn> = ColumnNullable<TColumn> extends true ? ColumnValue<TColumn> : Exclude<ColumnValue<TColumn>, null>;

type ColumnOutputValue<TColumn> = ColumnNullable<TColumn> extends true ? ColumnValue<TColumn> | null : Exclude<ColumnValue<TColumn>, null>;

export type TableDef<TColumns extends Record<string, AnyColumnDef> = Record<string, AnyColumnDef>> = {
  title: string;
  columns: TColumns;
  ids?: {
    databaseId?: string;
    dataSourceId?: string;
  };
};

export type RowEnvelope<TDef extends TableDef> = {
  data: RowOutput<TDef>;
  page: PageObjectResponse;
  _raw: PageObjectResponse;
  notionPage: NotionPage;
};

export type RelationColumnKeys<TDef extends TableDef> = {
  [K in keyof TDef["columns"]]: TDef["columns"][K]["propertyType"] extends "relation" ? K : never;
}[keyof TDef["columns"]];

type RelationKey<TDef extends TableDef> = RelationColumnKeys<TDef> extends never ? string : RelationColumnKeys<TDef> & string;

export type PopulateInstruction = true | "*" | readonly string[];

export type RelationPopulateMap<TDef extends TableDef> = Partial<Record<RelationColumnKeys<TDef>, PopulateInstruction>>;

export type RelationLinkOptions = {
  type?: "single_property" | "dual_property";
  syncedPropertyName?: string;
  syncedPropertyId?: string;
};

/**
 * Accepts any table handle as a relation target. TableHandle is invariant in its row types, so a
 * specific table is not assignable to TableHandle<TableDef>. This picks the members that are safe to widen.
 */
export type AnyTableHandle = Pick<TableHandle<TableDef>, "title" | "columns" | "getIds" | "cacheIds" | "getClient">;

export type RelationLinkConfig = {
  target: AnyTableHandle;
  options?: RelationLinkOptions;
};

export type RelationLinkMap<TDef extends TableDef> = Partial<Record<RelationColumnKeys<TDef>, RelationLinkConfig>>;

export type SelectOptions<TDef extends TableDef = TableDef> = {
  where?: TablePredicate<TDef>;
  orderBy?: SortDescriptor<TDef["columns"][keyof TDef["columns"]]> | Array<SortDescriptor<TDef["columns"][keyof TDef["columns"]]>>;
  rawFilter?: QueryDataSourceParameters["filter"];
  rawSorts?: QueryDataSourceParameters["sorts"];
  /**
   * Property names or IDs to request from Notion. Defaults to all declared column names on the table
   * so typed row decoding works on API version 2026-12-01. Pass `[]` to omit `filter_properties`.
   */
  filterProperties?: string[];
  /** Dated Notion API beta flags (for example `["status-group-filters-2026-10-06"]` when pinning API version 2026-03-11). */
  betas?: EndpointRequestOptions["betas"];
  pageSize?: number;
  startCursor?: string;
  populate?: RelationPopulateMap<TDef>;
};

export type SelectAllOptions<TDef extends TableDef = TableDef> = Omit<SelectOptions<TDef>, "startCursor">;

export type SelectResult<TDef extends TableDef> = {
  rows: Array<RowEnvelope<TDef>>;
  nextCursor: string | null;
  hasMore: boolean;
  /** True when Notion stopped the query at its result limit. Later rows cannot be read with a cursor; narrow the filter. */
  incomplete: boolean;
};

export type TargetOptions<TDef extends TableDef = TableDef> = {
  pageIds?: string[];
} & SelectOptions<TDef>;

export type UpdateOptions<TDef extends TableDef = TableDef> = TargetOptions<TDef> & {
  many?: boolean;
};

export type TableHandle<TDef extends TableDef> = {
  title: string;
  columns: TDef["columns"];
  getIds: () => { databaseId?: string; dataSourceId?: string };
  cacheIds: (ids: { databaseId?: string; dataSourceId?: string }) => void;
  getClient: () => Client | undefined;
  insert: {
    (data: RowInput<TDef>): Promise<RowEnvelope<TDef>>;
    (data: Array<RowInput<TDef>>): Promise<Array<RowEnvelope<TDef>>>;
  };
  select: (options?: SelectOptions<TDef>) => Promise<SelectResult<TDef>>;
  /** Follows pagination cursors and returns every matching row. */
  selectAll: (options?: SelectAllOptions<TDef>) => Promise<Array<RowEnvelope<TDef>>>;
  update: {
    (patch: RowPatch<TDef>, options?: UpdateOptions<TDef> & { many?: false }): Promise<RowEnvelope<TDef>>;
    (patch: RowPatch<TDef>, options: UpdateOptions<TDef> & { many: true }): Promise<Array<RowEnvelope<TDef>>>;
    (patch: RowPatch<TDef>, options?: UpdateOptions<TDef>): Promise<RowEnvelope<TDef> | Array<RowEnvelope<TDef>>>;
  };
  archive: (options?: TargetOptions<TDef>) => Promise<number>;
  restore: (options?: TargetOptions<TDef>) => Promise<number>;
  addRelation: <TKey extends RelationKey<TDef>, TTarget extends TableDef>(
    columnKey: TKey,
    target: TableHandle<TTarget>,
    options?: RelationLinkOptions
  ) => Promise<void>;
  addRelations: (relations: RelationLinkMap<TDef>) => Promise<void>;
} & {
  /** Phantom type for inference - not present at runtime */
  _def?: TDef;
};

export type RelationMap<TDef extends TableDef> = Partial<Record<RelationColumnKeys<TDef>, AnyTableHandle>>;

type RowAll<TDef extends TableDef> = {
  [K in keyof TDef["columns"]]: ColumnInputValue<TDef["columns"][K]>;
};

type RequiredKeys<TDef extends TableDef> = {
  [K in keyof TDef["columns"]]: ColumnOptional<TDef["columns"][K]> extends false ? K : never;
}[keyof TDef["columns"]];

type OptionalKeys<TDef extends TableDef> = {
  [K in keyof TDef["columns"]]: ColumnOptional<TDef["columns"][K]> extends true ? K : never;
}[keyof TDef["columns"]];

export type RowInput<TDef extends TableDef> = Simplify<Partial<Pick<RowAll<TDef>, OptionalKeys<TDef>>> & Pick<RowAll<TDef>, RequiredKeys<TDef>>>;

export type RowOutput<TDef extends TableDef> = Simplify<{
  [K in keyof TDef["columns"]]: ColumnOutputValue<TDef["columns"][K]>;
}>;

export type RowPatch<TDef extends TableDef> = Partial<RowInput<TDef>>;

export type SelectedRow<TDef extends TableDef> = RowEnvelope<TDef>;

// Type inference utilities
type ExtractDef<T> = T extends { _def?: infer D } ? (D extends TableDef ? D : never) : never;
export type InferInput<T> = RowInput<ExtractDef<T>>;
export type InferOutput<T> = RowOutput<ExtractDef<T>>;
export type InferEnvelope<T> = RowEnvelope<ExtractDef<T>>;
