import { buttonClass } from "./button";

/** A plain GET form, so search works before any script has loaded. */
export function SearchField({
  action,
  label,
  placeholder,
  submit,
}: {
  action: string;
  label: string;
  placeholder: string;
  submit: string;
}) {
  return (
    <form action={action} role="search" className="flex w-full max-w-xl flex-wrap gap-3">
      <input
        type="search"
        name="q"
        required
        maxLength={80}
        aria-label={label}
        placeholder={placeholder}
        className="min-h-14 min-w-0 flex-1 basis-56 rounded-control border-2 border-on-block bg-paper px-5 text-lg text-ink placeholder:text-ink/75"
      />
      <button type="submit" className={`${buttonClass("onBlock")} min-h-14`}>
        {submit}
      </button>
    </form>
  );
}
