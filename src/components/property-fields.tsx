import { styles } from "@/components/styles";

type Values = { name: string; addressLine: string; city: string; postcode: string };

const fields: [name: keyof Values, label: string][] = [
  ["name", "Name"],
  ["addressLine", "Address"],
  ["city", "City"],
  ["postcode", "Postcode"],
];

export function PropertyFields({ values }: { values?: Values }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map(([name, label]) => (
        <label key={name} className={styles.label}>
          {label}
          <input name={name} required defaultValue={values?.[name]} className={styles.input} />
        </label>
      ))}
    </div>
  );
}
