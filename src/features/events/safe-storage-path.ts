const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const FILE_NAME_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i;

export function isSafeVenuePhotoPath(userId: string, path: string) {
  if (!UUID_PATTERN.test(userId) || path.length > 200) return false;
  const prefix = `${userId}/venues/`;
  if (!path.startsWith(prefix)) return false;
  return FILE_NAME_PATTERN.test(path.slice(prefix.length));
}

export function isSafeAvatarObjectPath(userId: string, path: string) {
  if (!UUID_PATTERN.test(userId) || path.length > 160) return false;
  const prefix = `${userId}/`;
  if (!path.startsWith(prefix)) return false;
  const objectName = path.slice(prefix.length);
  return (
    FILE_NAME_PATTERN.test(objectName) ||
    /^profile\/avatar-[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i.test(
      objectName,
    )
  );
}
