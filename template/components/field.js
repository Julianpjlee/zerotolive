import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function Field({ label, name, ...props }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} required {...props} />
    </div>
  );
}
