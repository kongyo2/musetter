export const SMALL = "flex-1 py-3 text-sm font-medium";
export const Tabs = <T extends string>({
  tabs,
  tab,
  set,
  c = "flex-1 py-4 text-center",
  wrap = "",
}: {
  tabs: readonly (readonly [T, string])[];
  tab: T;
  set: (tab: T) => void;
  c?: string;
  wrap?: string;
}) => (
  <div className={"flex border-b border-border" + wrap}>
    {tabs.map(([id, label]) => (
      <button
        key={id}
        type="button"
        onClick={() => set(id)}
        className={c + " hover:bg-secondary/50 transition-colors relative"}
      >
        <span
          className={
            id === tab
              ? c === SMALL
                ? "text-foreground"
                : "font-bold text-foreground"
              : "text-muted-foreground"
          }
        >
          {label}
        </span>
        {id === tab && (
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-1 bg-primary rounded-full" />
        )}
      </button>
    ))}
  </div>
);
