const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function when(time: string) {
  const date = new Date(time);
  const year = date.getFullYear() === new Date().getFullYear() ? "" : " " + date.getFullYear();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getDate()} ${months[date.getMonth()]}${year}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
