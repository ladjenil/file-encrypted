document.getElementById("decryptForm").addEventListener("submit", async (e) => {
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
    try {
      const encryptedData = new Uint8Array(reader.result);
      const decrypted = await decryptData(encryptedData, password);

      let originalName = file.name.endsWith(".enc")
        ? file.name.slice(0, -4)
        : file.name;

      const blob = new Blob([decrypted]);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = originalName;
      link.click();

      status.textContent = `✅ File decrypted and downloaded as ${originalName}`;
    } catch (err) {
      console.error(err);
      status.textContent = "❌ Decryption failed! Wrong password or corrupt file.";
    }
  };
  reader.readAsArrayBuffer(file);
});
