import type { ColumnPropertyType, TableDef, AnyColumnDef } from "@/orm/schema/types";
import type { QueryDataSourceParameters } from "@notionhq/client/build/src/api-endpoints.js";

export type ColumnToken<TColumn extends AnyColumnDef = AnyColumnDef> = TColumn;

export type ComparisonOperator = "eq" | "neq" | "groupEq" | "groupNeq" | "gt" | "gte" | "lt" | "lte" | "contains" | "notContains" | "startsWith" | "endsWith";

export type CompoundOperator = "and" | "or";

export type ColumnFilterValue<TColumn extends AnyColumnDef> = FilterValueForProperty<TColumn["propertyType"]>;

type FilterValueForProperty<T extends ColumnPropertyType> = T extends "number"
  ? number
  : T extends "unique_id"
    ? number | string
    : T extends "checkbox"
      ? boolean
      : T extends "date" | "created_time" | "last_edited_time"
        ? string
        : T extends "select"
          ? string | { name: string }
          : T extends "status"
            ? string | { name: string } | ReadonlyArray<string | { name: string }>
            : T extends "multi_select"
              ? string
              : T extends "people" | "created_by" | "last_edited_by" | "relation"
                ? string | { id: string }
                : string;

export type ComparisonPredicate<TColumn extends AnyColumnDef = AnyColumnDef> = {
  kind: "comparison";
  operator: ComparisonOperator;
  column: TColumn;
  value: ColumnFilterValue<TColumn>;
};

export type NullPredicate<TColumn extends AnyColumnDef = AnyColumnDef> = {
  kind: "null";
  column: TColumn;
  isNull: boolean;
};

export type CompoundPredicate = {
  kind: "compound";
  operator: CompoundOperator;
  predicates: Predicate[];
};

export type Predicate<TColumn extends AnyColumnDef = AnyColumnDef> = ComparisonPredicate<TColumn> | NullPredicate<TColumn> | CompoundPredicate;

export type TablePredicate<TDef extends TableDef> = Predicate<TDef["columns"][keyof TDef["columns"]]>;

export type SortDirection = "asc" | "desc";

export type SortDescriptor<TColumn extends AnyColumnDef = AnyColumnDef> = {
  column: TColumn;
  direction: SortDirection;
};

export type QueryOverrides = {
  rawFilter?: QueryDataSourceParameters["filter"];
  rawSorts?: QueryDataSourceParameters["sorts"];
};
