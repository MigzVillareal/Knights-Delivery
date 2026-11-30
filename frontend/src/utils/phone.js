export function formatPhilippineMobileNumber(value) {
  const digits = value.replace(/\D/g, '');
  let subscriberNumber = digits.startsWith('63') && digits.length > 10
    ? digits.slice(2)
    : digits;
  if (subscriberNumber.startsWith('0')) {
    subscriberNumber = subscriberNumber.slice(1);
  }

  subscriberNumber = subscriberNumber.slice(0, 10);
  const groups = [
    subscriberNumber.slice(0, 3),
    subscriberNumber.slice(3, 6),
    subscriberNumber.slice(6, 10),
  ].filter(Boolean);

  return groups.join(' ');
}
