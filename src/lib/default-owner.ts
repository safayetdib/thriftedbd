/** New products are listed under Shaikh unless the admin picks someone else. */
const DEFAULT_OWNER = "shaikh";

/** Shaikh's id if that owner exists (any case, or a fuller "Shaikh …" name), else the first owner. */
export function defaultOwnerId(owners: { _id: string; name: string }[]) {
  const shaikh = owners.find((o) => {
    const name = o.name.trim().toLowerCase();
    return name === DEFAULT_OWNER || name.startsWith(`${DEFAULT_OWNER} `);
  });
  return (shaikh ?? owners[0])?._id ?? "";
}
