// encrypt.js
document.getElementById("encryptForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const fileInput = document.getElementById("fileInput");
  const password = document.getElementById("password").value;
  const status = document.getElementById("status");

  if (!fileInput.files.length || !password) {
    status.textContent = "Please select a file and enter a password!";
    return;
  }

  const file = fileInput.files[0];
  const reader = new FileReader();

  reader.onload = async function () {
    const fileData = new Uint8Array(reader.result);
    const encrypted = await encryptData(fileData, password);

    // Add `.enc` extension
    const encryptedFileName = file.name + ".enc";

    const blob = new Blob([encrypted], { type: "application/octet-stream" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = encryptedFileName;

    // Append → Click → Remove (to make it work offline)
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    status.textContent = `✅ File encrypted and downloaded as ${encryptedFileName}`;
  };

  reader.readAsArrayBuffer(file);
});
