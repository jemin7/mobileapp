package expo.modules.hrmsdownloadmanager

import android.net.Uri
import android.os.Environment
import android.os.Build
import android.content.ContentValues
import android.provider.MediaStore
import java.io.File
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class HrmsDownloadManagerModule : Module() {

  override fun definition() = ModuleDefinition {
    Name("HrmsDownloadManager")

    AsyncFunction("saveFile") { sourceUri: String, fileName: String, mimeType: String ->
      val context = appContext.reactContext ?: error("Android context is unavailable.")
      require(Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        "Saving files directly requires Android 10 or later."
      }
      require(fileName.matches(Regex("[A-Za-z0-9._-]+"))) { "Invalid download filename." }

      val uri = Uri.parse(sourceUri)
      require(uri.scheme == "file") { "Invalid download file." }
      val source = File(requireNotNull(uri.path)).canonicalFile
      require(source.parentFile == context.cacheDir.canonicalFile &&
        (source.name.startsWith("receipt-preview-") ||
          source.name.matches(Regex("[0-9]+-EN-Time-HR-Payslip-[0-9]+\\.pdf")))) {
        "Invalid download file."
      }
      val resolver = context.contentResolver
      val values = ContentValues().apply {
        put(MediaStore.Downloads.DISPLAY_NAME, fileName)
        put(MediaStore.Downloads.MIME_TYPE, mimeType)
        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
        put(MediaStore.Downloads.IS_PENDING, 1)
      }
      val destination = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
        ?: error("Could not create the file in Downloads.")
      try {
        source.inputStream().use { input ->
          val output = resolver.openOutputStream(destination)
            ?: error("Could not write the file in Downloads.")
          output.use { input.copyTo(it) }
        }
        values.clear()
        values.put(MediaStore.Downloads.IS_PENDING, 0)
        check(resolver.update(destination, values, null, null) == 1) {
          "Could not finish saving the file."
        }
      } catch (error: Exception) {
        runCatching { resolver.delete(destination, null, null) }
        throw error
      }
    }
  }
}